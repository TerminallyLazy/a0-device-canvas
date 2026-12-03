"""Issue a short-lived host installer and recognize its pinned SSH identity."""
import base64
import gzip
import hashlib
import hmac
import ipaddress
import json
from pathlib import Path
import re
import secrets
import socket
import threading
import time
import textwrap

HOST_FILES = Path(__file__).resolve().parents[1] / "host"
_offers = {}
_offer_lock = threading.Lock()
OFFER_SECONDS = 900


def address(data):
    host = str(data.get("host", "")).strip()
    try:
        port = int(data.get("port", 5094))
    except (TypeError, ValueError):
        port = 0
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9.:-]{0,252}", host) or not 1 <= port <= 65535:
        raise ValueError("Enter the host address and an SSH port between 1 and 65535.")
    return host, port


def proof_key(data):
    from usr.plugins.device_canvas.helpers import runtime
    host, port = address(data)
    # Domain-separated proof, independent of the SSH authentication key.
    with runtime.LOCK:
        seed = runtime.private_dir() / "pairing-seed"
        if not seed.exists():
            with seed.open("xb") as stream:
                stream.write(secrets.token_bytes(32))
            seed.chmod(0o600)
        return hmac.new(seed.read_bytes(), f"device-canvas/{host}:{port}".encode(), hashlib.sha256).hexdigest()


def setup_script(data, client_key):
    _, port = address(data)
    try:
        bind = str(ipaddress.ip_address(str(data.get("bind") or "127.0.0.1").strip()))
    except ValueError:
        raise ValueError("Enter the IP address of a network interface on the device host.") from None
    if ipaddress.ip_address(bind).is_unspecified:
        raise ValueError("Choose loopback or a specific network interface on the device host.")
    config = {"clientKey": client_key, "ticket": proof_key(data), "port": port, "bind": bind,
              "allowAgent": data.get("allow_agent", True) is True}
    files = {name: (HOST_FILES / name).read_text() for name in
             ("server.mjs", "settings.mjs", "package.json", "package-lock.json")}
    payload = gzip.compress(json.dumps({"files": files, "config": config}).encode())
    encoded = textwrap.fill(base64.b64encode(payload).decode(), width=76)
    installer = (HOST_FILES / "setup.cjs").read_text()
    bootstrap = (HOST_FILES / "node-runtime.sh").read_text()
    return (bootstrap + "\ndevice_canvas_setup() {\ndevice_canvas_node || return 1\n"
            "node <<'DEVICE_CANVAS_NODE'\n" + installer + "\ninstall(`" + encoded +
            "`).catch(e=>{console.error(e.message);process.exitCode=1;});\nDEVICE_CANVAS_NODE\n}\ndevice_canvas_setup\n")


def offer(data, client_key):
    script = setup_script(data, client_key)
    with _offer_lock:
        now = time.monotonic()
        for key in [k for k, (expires, _) in _offers.items() if expires <= now]:
            del _offers[key]
        if len(_offers) >= 64:
            del _offers[next(iter(_offers))]
        token = secrets.token_urlsafe(24)
        _offers[token] = (now + OFFER_SECONDS, script)
    return {"token": token, "sha256": hashlib.sha256(script.encode()).hexdigest()}


def redeem(token):
    if not re.fullmatch(r"[A-Za-z0-9_-]{32}", token):
        return None
    with _offer_lock:
        entry = _offers.pop(token, None)
    if entry and entry[0] > time.monotonic():
        return entry[1]
    return None


def discover(data):
    host, port = address(data)
    ticket = proof_key(data)
    try:
        with socket.create_connection((host, port), timeout=1.5) as peer:
            deadline = time.monotonic() + 1.5
            data = bytearray()
            while b"\n" not in data and len(data) < 256:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return {"state": "waiting"}
                peer.settimeout(remaining)
                chunk = peer.recv(256 - len(data))
                if not chunk:
                    break
                data.extend(chunk)
            banner = bytes(data).split(b"\n", 1)[0].strip()
    except OSError:
        return {"state": "waiting"}
    match = re.fullmatch(rb"SSH-2.0-DeviceCanvas_([12]) ([A-Za-z0-9+/]{68})\.([a-f0-9]{64})(?:\.([01]))?", banner)
    if not match or (match[1] == b"2") != bool(match[4]):
        return {"state": "other"}
    key = b"ssh-ed25519 " + match[2]
    signed = key + b" " + match[4] if match[4] else key
    signature = hmac.new(bytes.fromhex(ticket), signed, hashlib.sha256).hexdigest().encode()
    if not hmac.compare_digest(signature, match[3]):
        return {"state": "other"}
    return {"state": "ready", "host_key": key.decode("ascii"),
            "agent": match[4] == b"1" if match[4] else None}

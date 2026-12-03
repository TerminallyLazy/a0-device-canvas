"""Instance-owned SSH transport and chat-scoped device sessions."""
import atexit
import base64
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import tempfile
import threading
import time
from urllib.parse import urlencode

from agent import Agent, AgentContext
from usr.plugins.device_canvas.helpers.pairing import address
from usr.plugins.device_canvas.helpers.targeting import choose
from helpers import files, plugins

PRIVATE = Path(files.get_abs_path("usr", ".device-canvas"))
LOCK = threading.RLock()
sessions = {}
agent_grants = set()
focus = {}
drivers = {}
locks = {}
def operation_lock(*key):
    with LOCK:
        return locks.setdefault(key, threading.RLock())

_tunnel = None
_sock = None
MAX_MEDIA = 16 * 1024 * 1024


def enabled():
    if plugins.get_toggle_state("device_canvas") != "enabled":
        raise ValueError("Devices is disabled.")


def private_dir():
    PRIVATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    return PRIVATE


def public_key():
    with LOCK:
        key = private_dir() / "client"
        if not key.exists():
            subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(key)], check=True, capture_output=True)
        return " ".join(key.with_suffix(".pub").read_text().split()[:2])


def settings():
    path = PRIVATE / "host.json"
    return json.loads(path.read_text()) if path.exists() else {}


def save_settings(profile):
    with tempfile.NamedTemporaryFile(mode="w", dir=PRIVATE, delete=False) as tmp:
        path = Path(tmp.name)
        try:
            json.dump(profile, tmp)
            tmp.flush()
            path.replace(PRIVATE / "host.json")
        finally:
            path.unlink(missing_ok=True)


def configure(data):
    global _tunnel, _sock
    host, port = address(data)
    fields = str(data.get("host_key", "")).strip().split()
    if len(fields) < 2 or fields[0] != "ssh-ed25519":
        raise ValueError("Paste the host public key printed by the device host.")
    raw = base64.b64decode(fields[1], validate=True)
    if len(raw) != 51 or raw[:19] != bytes.fromhex("0000000b7373682d6564323535313900000020"):
        raise ValueError("Invalid Ed25519 host key.")
    with LOCK:
        public_key()
        profile = dict(host=host, port=port, host_key=" ".join(fields[:2]))
        saved = settings()
        same_host = all(saved.get(key) == value for key, value in profile.items())
        if same_host:
            profile = {**saved, **profile}
        if isinstance(data.get("agent_preference"), bool):
            profile["agent_preference"] = data["agent_preference"]
        if same_host:
            ensure_tunnel()
            if profile != saved:
                save_settings(profile)
        else:
            # Authenticate the candidate before disturbing the current host or its devices.
            proc, sock = start_tunnel(profile)
            try:
                cleanup()
                save_settings(profile)
            except BaseException:
                discard_tunnel(proc, sock)
                raise
            _tunnel, _sock = proc, sock
        return {"fingerprint": "SHA256:" + base64.b64encode(hashlib.sha256(raw).digest()).decode().rstrip("=")}


def start_tunnel(profile):
    directory = Path(tempfile.mkdtemp(prefix="ssh-", dir=PRIVATE))
    known, sock = directory / "known", directory / "api.sock"
    proc = None
    try:
        known.write_text("device-canvas " + profile["host_key"] + "\n")
        cmd = ["ssh","-F","/dev/null","-N","-T","-oBatchMode=yes","-oIdentitiesOnly=yes",
               "-oStrictHostKeyChecking=yes","-oHostKeyAlias=device-canvas","-oGlobalKnownHostsFile=/dev/null",
               "-oUserKnownHostsFile=" + str(known),"-oExitOnForwardFailure=yes","-oConnectTimeout=6",
               "-oServerAliveInterval=10","-oServerAliveCountMax=2","-oStreamLocalBindMask=0177",
               "-i",str(PRIVATE / "client"),"-p",str(profile["port"]),"-L",str(sock)+":device-canvas:80",
               "devices@" + profile["host"]]
        proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(90):
            if proc.poll() is not None:
                break
            if sock.exists():
                return proc, sock
            time.sleep(0.1)
        raise ValueError("SSH pairing failed. Check that the companion is running at this address and that its host key matches.")
    except BaseException:
        discard_tunnel(proc, sock)
        raise


def ensure_tunnel():
    global _tunnel, _sock
    with LOCK:
        if _tunnel and _tunnel.poll() is None and _sock and _sock.exists():
            return _sock
        profile = settings()
        if not profile:
            raise ValueError("Pair a device host first.")
        public_key()
        stop_tunnel()
        _tunnel, _sock = start_tunnel(profile)
        return _sock


def discard_tunnel(proc, sock):
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
    if sock:
        sock.unlink(missing_ok=True)
        (sock.parent / "known").unlink(missing_ok=True)
        sock.parent.rmdir()


def stop_tunnel():
    global _tunnel, _sock
    discard_tunnel(_tunnel, _sock)
    _tunnel = _sock = None


def cleanup():
    with LOCK:
        for driver in list(drivers.values()):
            release_driver(driver)
        focus.clear()
        drivers.clear()
        sessions.clear()
        agent_grants.clear()
        stop_tunnel()


atexit.register(cleanup)


class UnixHTTP(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(str(ensure_tunnel()))


def call(path, body=None, binary=False):
    connection = UnixHTTP("device", timeout=205)
    try:
        connection.request("POST" if body is not None else "GET", path,
                           json.dumps(body) if body is not None else None, {"Content-Type": "application/json"})
        response = connection.getresponse()
        raw = response.read(MAX_MEDIA + 1)
        if len(raw) > MAX_MEDIA:
            raise ValueError("Device response exceeds the size limit.")
        if response.status != 200:
            try:
                reason = json.loads(raw)["error"]
            except (ValueError, KeyError, TypeError):
                reason = "Device host returned HTTP " + str(response.status)
            raise ValueError(reason)
        return raw if binary else json.loads(raw)
    except (OSError, http.client.HTTPException) as exc:
        raise ValueError("The paired device host is unavailable. Check its connection.") from exc
    finally:
        connection.close()


def context(chat):
    enabled()
    if not isinstance(chat, str) or not AgentContext.get(chat):
        raise ValueError("Select an existing chat first.")
    return chat


def authority(actor):
    """Follow identities installed by Agent Zero's call_subordinate tool."""
    seen = set()
    while actor and id(actor) not in seen:
        seen.add(id(actor))
        ctx = actor.context
        if AgentContext.get(ctx.id) is not ctx:
            break
        if ctx.id in agent_grants:
            return ctx.id
        parent = actor.get_data(Agent.DATA_NAME_SUPERIOR)
        if not parent or actor.number != parent.number + 1:
            break
        children = parent.get_data("_subordinates")
        if not isinstance(children, dict) or children.get(ctx.id) is not actor:
            break
        if ctx is not parent.context and (ctx.get_output_data("parent_context_id") != parent.context.id
                or ctx.get_output_data("parent_agent_number") != parent.number
                or ctx.get_output_data("parent_context_kind") != "subordinate"):
            break
        actor = parent
    return None


def focused(chat):
    event = focus.get(chat)
    if event and event["chat"] != chat and chat in agent_grants:
        child = AgentContext.get(event["chat"])
        if child and authority(child.agent0) == chat and child.id in sessions:
            return child.id
    return chat


def selection(chat, handle, for_agent=False):
    context(chat)
    with LOCK:
        owner = chat if for_agent else focused(chat)
        selected = sessions.get(owner)
        if not selected or selected["handle"] != handle:
            raise ValueError("This device session has closed or changed.")
        return selected


def device_args(current):
    return {k: current["device"][k] for k in ("id", "platform")}


def device_key(device):
    return (device["platform"], device["id"])


def release_driver(driver):
    if driver:
        try:
            call("/agent", {**driver["device"], "session": driver["session"], "action": "release"})
        except ValueError:
            pass  # Host also expires its idle automation sessions.


def forget(chat):
    with LOCK:
        current = sessions.get(chat)
        if not current:
            return
        key = device_key(current["device"])
    with operation_lock("device", *key):
        with LOCK:
            if sessions.get(chat) is not current:
                return
            sessions.pop(chat)
            driver = drivers.get(key)
            if not driver:
                return
            driver["users"].discard(chat)
            if driver["users"]:
                return
            drivers.pop(key)
        release_driver(driver)


def operation(chat, action, data, *, actor=None):
    context(chat)
    if actor and actor.context is not AgentContext.get(chat):
        raise ValueError("Device access belongs to the calling agent's live chat.")
    with operation_lock("chat", chat):
        with LOCK:
            family = authority(actor) if actor else chat
            if actor and not family:
                raise ValueError("Enable device control for this chat or its parent in Devices.")
            owner = chat if actor or action == "open" else focused(chat)
            current = sessions.get(owner)
            if action == "status":
                return {"current": current, "allowed": bool(family) if actor else chat in agent_grants,
                        "focus": focus.get(chat), "host": settings().get("host")}
        if action == "grant" and not actor:
            with LOCK:
                if data.get("allow") is True:
                    agent_grants.add(chat)
                    return {"allowed": True}
                agent_grants.discard(chat)
                focus.pop(chat, None)
                active = [k for k, driver in drivers.items() if driver["family"] == chat]
            for key in active:
                with operation_lock("device", *key):
                    with LOCK:
                        driver = drivers.get(key)
                        if driver and driver["family"] == chat:
                            drivers.pop(key)
                        else:
                            driver = None
                    release_driver(driver)
            return {"allowed": False}
        if action == "list":
            return call("/devices")
        if action == "open":
            if actor:
                with LOCK:
                    preferred = [current, sessions.get(focused(family)), sessions.get(family)]
                chosen = choose(call("/devices")["devices"], data, preferred, actor)
                if chosen.get("needs_selection"):
                    return chosen
                requested = {k: chosen[k] for k in ("id", "platform")}
            else:
                requested = {k: str(data.get(k, "")) for k in ("id", "platform")}
            with operation_lock("device", *device_key(requested)):
                if not current or device_args(current) != requested:
                    device = call("/open", requested)["device"]
                    if not current or device_key(current["device"]) != device_key(device):
                        current = {"device": device, "handle": secrets.token_hex(16), "host": settings()["host"]}
            if sessions.get(chat) is not current:
                forget(chat)
            with LOCK:
                if actor and authority(actor) != family:
                    raise ValueError("Device permission was revoked.")
                sessions[chat] = current
                if actor:
                    focus[family] = {"chat": chat, "id": secrets.token_hex(8), "at": time.time()}
                else:
                    focus.pop(chat, None)
            return current
        if action == "stop_target" and not actor:
            args = {k: str(data.get(k, "")) for k in ("id", "platform")}
        else:
            current = selection(chat, data.get("handle"), for_agent=bool(actor))
            args = device_args(current)
        key = device_key(args)
        with operation_lock("device", *key):
            if actor and authority(actor) != family:
                raise ValueError("Device permission was revoked.")
            if action != "stop_target":
                selection(chat, data.get("handle"), for_agent=bool(actor))
            if action in ("stop_target", "shutdown", "close"):
                if action != "close":
                    with LOCK:
                        shared = any(other != owner and device_key(s["device"]) == key
                                     and AgentContext.get(other) for other, s in sessions.items())
                    if actor or shared:
                        raise ValueError("Another chat has this device open or shutdown requires the user.")
                    call("/stop", args)
                if current and device_args(current) == args:
                    forget(owner)
                return {}
            if action == "setting" and not actor:
                return call("/settings", {**args, "setting": data.get("setting"), "value": data.get("value")})
            if action == "screenshot":
                return call("/screenshot?" + urlencode(args), binary=True)
            if action in {"launch", "tap", "text", "snapshot", "swipe", "home", "back"}:
                with LOCK:
                    driver = drivers.get(key)
                    if driver and driver["family"] != family:
                        raise ValueError("Another chat is driving this device. Choose another target or wait for release.")
                    if not driver:
                        driver = {"family": family, "session": secrets.token_hex(16), "users": set(), "device": args}
                    payload = {k: data[k] for k in ("app", "ref", "text", "url", "points") if k in data}
                result = call("/agent", {**args, **payload, "action": action, "session": driver["session"]})
                with LOCK:
                    driver["users"].add(owner)
                    drivers[key] = driver
                return result
            raise ValueError("Unknown device action.")

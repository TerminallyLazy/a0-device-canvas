import asyncio
import base64
from io import StringIO
import os
from pathlib import Path
import re
import subprocess
from tempfile import NamedTemporaryFile
from uuid import UUID

from cryptography.exceptions import UnsupportedAlgorithm
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from dotenv.parser import parse_stream
from flask import jsonify

from agent import AgentContext
from helpers import files, projects, secrets
from helpers.api import ApiHandler
from usr.plugins.device_canvas.helpers import asc_lookup, runtime


def team_credentials(data):
    key_id = str(data.get("key_id", "")).strip().upper()
    issuer = str(data.get("issuer", "")).strip()
    if not re.fullmatch(r"[A-Z0-9]{10}", key_id):
        raise ValueError("Enter the 10-character Key ID shown beside the key on Apple’s Team Keys page.")
    try:
        issuer = str(UUID(issuer))
    except ValueError:
        raise ValueError("Copy the Issuer ID from the top of Apple’s Team Keys page.") from None
    pem = data.get("private_key")
    if not isinstance(pem, str) or len(pem) > 8192 or not pem.strip().startswith("-----BEGIN PRIVATE KEY-----"):
        raise ValueError("Choose the .p8 private key downloaded from Apple.")
    try:
        key = serialization.load_pem_private_key(pem.strip().encode("ascii"), password=None)
    except (ValueError, TypeError, UnicodeError, UnsupportedAlgorithm):
        raise ValueError("This file could not be read as an Apple .p8 private key.") from None
    if not isinstance(key, ec.EllipticCurvePrivateKey) or not isinstance(key.curve, ec.SECP256R1):
        raise ValueError("Choose the App Store Connect team key from Apple’s Team Keys page.")
    normalized = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                   serialization.NoEncryption())
    return {"ASC_KEY_ID": key_id, "ASC_ISSUER_ID": issuer,
            "ASC_PRIVATE_KEY_B64": base64.b64encode(normalized).decode("ascii")}


def saved_values(manager):
    values = manager.load_secrets()
    return {key: values[key] for key in asc_lookup.SECRET_NAMES if values.get(key)}


def save_verified(manager, path, credentials, previous):
    # The native editor also takes this lock. Keep unrelated dotenv entries byte-for-byte.
    with manager._lock:
        raw = manager.read_secrets_raw()
        current = manager.parse_env_content(raw)
        if any(current.get(k, "") != previous.get(k, "") for k in credentials):
            raise ValueError("This connection changed while Apple was verifying it. Reopen setup and try again.")
        content = "".join(b.original.string for b in parse_stream(StringIO(raw))
                          if (b.key or "").upper() not in credentials)
        if content and not content.endswith("\n"):
            content += "\n"
        content += "".join(f"{name}={value}\n" for name, value in credentials.items())
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as tmp:
            try:
                tmp.write(content)
                tmp.flush()
                os.fsync(tmp.fileno())
                os.replace(tmp.name, path)
            finally:
                Path(tmp.name).unlink(missing_ok=True)
    manager._invalidate_all_caches()


def handle(data):
    runtime.enabled()
    choices = [{"name": p["name"], "title": p.get("title") or p["name"]}
               for p in projects.get_active_projects_list()]
    action = data.get("action")
    project = data.get("project")
    if project is None and action == "status":
        ctx = AgentContext.get(data.get("chat") or "")
        project = (projects.get_context_project_name(ctx) if ctx else "") or ""
    if not isinstance(project, str) or (project and project not in {p["name"] for p in choices}):
        raise ValueError("Select an existing project or All chats.")
    manager = secrets.get_project_secrets_manager(project) if project else secrets.get_default_secrets_manager()
    own = saved_values(manager)
    effective = saved_values(secrets.get_project_secrets_manager(project, merge_with_global=True)) if project else own
    complete = len(effective) == len(asc_lookup.SECRET_NAMES)
    if action == "status":
        return {"project": project, "projects": choices, "configured": complete,
                "inherited": bool(project and not own and complete)}
    if action == "test" and not complete:
        raise ValueError("Add a team key to test this connection.")
    if action not in {"connect", "test"}:
        raise ValueError("Unsupported connection action.")
    credentials = team_credentials(data) if action == "connect" else effective
    asc_lookup.read_page(asc_lookup.list_args("apps", "", "", 1), credentials)
    if action == "connect":
        path = projects.get_project_meta(project, "secrets.env") if project else secrets.DEFAULT_SECRETS_FILE
        save_verified(manager, Path(files.get_abs_path(path)), credentials, own)
    return {"verified": True}


class AppleConnect(ApiHandler):
    async def process(self, input, request):
        try:
            data = await asyncio.to_thread(handle, input)
        except ValueError as error:
            data = {"error": str(error)}
        except (OSError, subprocess.SubprocessError):
            data = {"error": "Could not finish setup. Check that Agent Zero can reach GitHub and Apple, then retry."}
        response = jsonify(data)
        response.headers["Cache-Control"] = "no-store"
        return response

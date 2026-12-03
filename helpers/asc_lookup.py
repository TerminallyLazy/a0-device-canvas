import asyncio
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

from helpers import files, secrets
from helpers.tool import Response, Tool


INSTALLER = Path(__file__).resolve().parents[1] / "skills" / "asc-cli-usage" / "install.sh"
SECRET_NAMES = ("ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_PRIVATE_KEY_B64")
LIST_COMMANDS = {
    "apps": ("apps", "list"),
    "builds": ("builds", "list"),
    "versions": ("versions", "list"),
    "groups": ("testflight", "groups", "list"),
}


def ensure_cli() -> Path:
    directory = Path(files.get_abs_path("usr", ".app-store-connect", "bin"))
    subprocess.run(["/bin/sh", str(INSTALLER), str(directory)], check=True,
                   stdout=subprocess.DEVNULL, timeout=600)
    return directory / "asc"


def list_args(action, app, bundle_id, limit):
    if action not in LIST_COMMANDS:
        raise ValueError("Choose status, apps, builds, versions or groups.")
    if type(limit) is not int or not 1 <= limit <= 50:
        raise ValueError("limit must be an integer from 1 through 50.")
    args = list(LIST_COMMANDS[action])
    if action == "apps":
        if app:
            raise ValueError("Use bundle_id to filter apps.")
        if bundle_id:
            if not isinstance(bundle_id, str) or not re.fullmatch(r"[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+", bundle_id):
                raise ValueError("Supply a bundle identifier such as com.example.app.")
            args.extend(["--bundle-id", bundle_id])
    else:
        if not isinstance(app, str) or not re.fullmatch(r"[0-9]{1,20}", app) or bundle_id:
            raise ValueError("Supply the numeric App Store Connect app ID in app.")
        args.extend(["--app", app])
    return [*args, "--limit", str(limit), "--output", "json"]


def run_cli(args, credentials):
    binary = ensure_cli()
    # A clean cwd and HOME isolate profile, project config and credential discovery.
    with TemporaryDirectory(prefix="asc-lookup-") as home:
        env = {"HOME": home, "PATH": os.defpath, "ASC_BYPASS_KEYCHAIN": "1",
               "DO_NOT_TRACK": "1", "NO_COLOR": "1"}
        result = subprocess.run([binary, *args], cwd=home, env={**env, **credentials},
                                capture_output=True, text=True, timeout=65)
        if result.returncode:
            diagnostic = result.stderr.lower()
            if "401" in diagnostic or "unauthorized" in diagnostic:
                raise ValueError("Apple rejected the key. Check the issuer ID, key ID and private key belong to the same active team key.")
            if "403" in diagnostic or "forbidden" in diagnostic:
                raise ValueError("Apple denied access. Check the key’s role and your team’s pending agreements.")
            raise ValueError("The App Store Connect request failed. Check the network, account access and selected app, then try again.")
        return result.stdout


def read_page(args, credentials):
    payload = json.loads(run_cli(args, credentials))
    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
        raise ValueError("Apple returned an unexpected list response. Try again.")
    return {"data": payload["data"], "more_available": bool((payload.get("links") or {}).get("next"))}


def lookup(context, action, app="", bundle_id="", limit=10):
    args = None if action == "status" else list_args(action, app, bundle_id, limit)
    stored = secrets.get_secrets_manager(context).load_secrets()
    credentials = {key: stored[key] for key in SECRET_NAMES if stored.get(key)}
    missing = [key for key in SECRET_NAMES if key not in credentials]
    if args is None:
        return {"cli": run_cli(["version"], {}).strip(), "credentials_present": not missing,
                "missing_secrets": missing, "apple_contacted": False}
    if missing:
        raise ValueError("Open Devices → App Store Connect to connect this account. Missing secrets: " + ", ".join(missing))
    return read_page(args, credentials)


class AscLookup(Tool):
    async def execute(self, action="", app="", bundle_id="", limit=10, **kwargs):
        try:
            data = await asyncio.to_thread(lookup, self.agent.context, action, app, bundle_id, limit)
            return Response(message=json.dumps(data, ensure_ascii=False), break_loop=False)
        except (subprocess.SubprocessError, OSError):
            return Response(message="The ASC executable could not run. Check the CLI download, supported architecture and network.", break_loop=False)
        except (KeyError, json.JSONDecodeError):
            return Response(message="asc returned an unexpected response.", break_loop=False)
        except ValueError as error:
            return Response(message=str(error), break_loop=False)

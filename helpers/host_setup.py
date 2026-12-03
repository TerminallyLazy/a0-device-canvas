"""Use the existing, write-enabled A0 CLI destination for a user-initiated installation."""
import hashlib
import secrets
from agent import AgentContext
from helpers import plugins
from helpers.errors import RepairableException
from helpers.tool_policy import ensure_retired_host_tool_allowed, ensure_tool_allowed
from plugins._a0_connector.helpers.host_execution import HostExecution
from plugins._a0_connector.helpers.ws_runtime import (
    launcher_gateway_metadata_for_sid, launcher_gateway_status, remote_exec_metadata_for_sid, remote_file_metadata_for_sid,
    remote_tool_sids_for_context, select_remote_exec_target_sid,
)

from usr.plugins.device_canvas.helpers import pairing, runtime


def target(chat):
    ctx = AgentContext.get(chat) if isinstance(chat, str) and chat else None
    if not ctx or not {"_a0_connector", "_code_execution"}.issubset(plugins.get_enabled_plugins(ctx.agent0)):
        return None
    # HostExecution routes through the same selector. An ambiguous set stays manual.
    sid = select_remote_exec_target_sid(ctx.id, require_writes=True)
    eligible = [s for s in remote_tool_sids_for_context(ctx.id)
                if (remote_exec_metadata_for_sid(s) or {}).get("enabled")
                and (remote_file_metadata_for_sid(s) or {}).get("enabled")
                and (remote_file_metadata_for_sid(s) or {}).get("write_enabled")]
    gateway = launcher_gateway_metadata_for_sid(sid) if sid else None
    if gateway and (not gateway["master_enabled"] or not gateway["scopes"].get("code_execution")):
        return None
    if not sid or (eligible != [sid] and not (gateway and not launcher_gateway_status()["multiple_hosts"])):
        return None
    root = (remote_file_metadata_for_sid(sid) or {}).get("root_path", "")
    if not root.startswith("/"):
        return None
    args = {"runtime": "terminal", "destination": "host"}
    try:
        ensure_tool_allowed(ctx.agent0, "code_execution_tool", canonical_id="plugin:_code_execution:code_execution_tool", tool_args=args)
        ensure_retired_host_tool_allowed(ctx.agent0, "code_execution_remote", tool_args=args)
    except RepairableException:
        return None
    return ctx, {"id": hashlib.sha256(sid.encode()).hexdigest(),
                 "name": (gateway or {}).get("host_label") or "your connected computer",
                 "kind": "launcher" if gateway else "cli"}


def availability(chat):
    connected = target(chat)
    if connected:
        return {"connector": connected[1], "launcher_hint": ""}
    status = launcher_gateway_status()
    gateway = status.get("gateway")
    hint = ""
    if status.get("multiple_hosts"):
        hint = "Several Launcher hosts are connected. Select one host for this instance to use one-click setup."
    elif gateway and (not gateway.get("master_enabled") or not gateway["scopes"].get("code_execution")):
        hint = "In A0 Launcher, open Host access for this instance. Enable Edit files and Run commands. This page updates automatically."
    elif gateway:
        hint = "Launcher is connected. This chat needs an available Mac or Linux host with permission to run setup."
    return {"connector": None, "launcher_hint": hint}


async def start(data):
    current = target(data.get("chat"))
    if not current or current[1]["id"] != data.get("connector"):
        raise ValueError("The connected host changed. Reopen Device host or use the Terminal option.")
    ctx, _ = current
    script = pairing.setup_script(data, runtime.public_key())
    args = {"runtime": "terminal", "destination": "host", "session": 10000 + secrets.randbelow(1000000),
            "code": ("sh <<'DEVICE_CANVAS_INSTALL'\n" + script + "DEVICE_CANVAS_INSTALL\n"
                     "if [ $? -ne 0 ]; then printf '%s\\n' DEVICE_CANVAS_SETUP_FAILED; fi")}
    result = await HostExecution(ctx.agent0, args).execute()
    # Connector output can include the echoed command. Return only fixed diagnostics.
    if result.message.startswith(("Error (runtime=", "host execution:")) or "DEVICE_CANVAS_SETUP_FAILED" in result.message.splitlines():
        raise ValueError("The host connector could not start setup. Use the Terminal option on the device computer.")
    return {"started": True}

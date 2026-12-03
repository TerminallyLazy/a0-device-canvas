import asyncio
import json
from flask import Response
from helpers.api import ApiHandler
from usr.plugins.device_canvas.helpers import pairing, runtime


class Devices(ApiHandler):
    async def process(self, input, request):
        try:
            runtime.enabled()
            action = input.get("action")
            if action in {"setup", "host_access"}:
                from usr.plugins.device_canvas.helpers.host_setup import availability
                access = availability(input.get("chat"))
                if action == "host_access":
                    return access
                return {"client_key": await asyncio.to_thread(runtime.public_key), "profile": runtime.settings(), **access}
            if action == "setup_command":
                command = await asyncio.to_thread(lambda: pairing.offer(input, runtime.public_key()))
                return Response(json.dumps(command), mimetype="application/json",
                                headers={"Cache-Control": "no-store"})
            if action == "start_companion":
                from usr.plugins.device_canvas.helpers.host_setup import start
                return await start(input)
            if action == "discover":
                return await asyncio.to_thread(pairing.discover, input)
            if action == "connect":
                return await asyncio.to_thread(runtime.configure, input)
            if action not in {"list","open","close","shutdown","grant","status","launch","rotate","stop_target","setting","screenshot"}:
                raise ValueError("Unknown device action.")
            result = await asyncio.to_thread(runtime.operation, input.get("chat"), action, input)
            if isinstance(result,bytes):
                mime = "image/png" if result.startswith(b"\x89PNG") else "image/jpeg"
                return Response(result,mimetype=mime,headers={"Cache-Control":"no-store"})
            return result
        except (ValueError, OSError) as exc:
            return {"error": str(exc)}

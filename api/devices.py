import asyncio
from flask import Response
from helpers.api import ApiHandler
from usr.plugins.device_canvas.helpers import runtime


class Devices(ApiHandler):
    async def process(self, input, request):
        try:
            runtime.enabled()
            action = input.get("action")
            if action == "setup":
                return {"client_key": await asyncio.to_thread(runtime.public_key), "profile": runtime.settings()}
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

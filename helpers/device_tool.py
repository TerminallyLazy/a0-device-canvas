import asyncio
import json

from helpers import chat_media, history, parallel_tools
from helpers.tool import Tool, Response
from usr.plugins.device_canvas.helpers import runtime


class DeviceTool(Tool):
    image_path = None

    async def execute(self, action="", **kwargs):
        self.image_path = None
        try:
            result = await asyncio.to_thread(runtime.operation, self.agent.context.id, action, kwargs, actor=self.agent)
            if isinstance(result, bytes):
                if result.startswith(b"\x89PNG\r\n\x1a\n"):
                    mime = "image/png"
                elif result.startswith(b"\xff\xd8"):
                    mime = "image/jpeg"
                else:
                    raise ValueError("The host did not return a device image.")
                image = chat_media.save_image_bytes(context_id=self.agent.context.id, payload=result,
                                                    mime_type=mime, category="screenshots", source="device")
                self.image_path = image.a0_path
                result = {"screenshot": image.a0_path, "mime": image.mime}
            return Response(message=json.dumps(result, ensure_ascii=False), break_loop=False)
        except (ValueError, OSError) as exc:
            return Response(message=str(exc), break_loop=False)

    async def after_execution(self, response, **kwargs):
        await super().after_execution(response, **kwargs)
        if self.image_path:
            message = history.RawMessage(raw_content=[{"type": "image_url", "image_url": {"url": self.image_path}}],
                                         preview="Device screenshot")
            if not parallel_tools.queue_parallel_parent_history(self.agent, content=message, tokens=1500):
                self.agent.hist_add_message(False, content=message, tokens=1500)

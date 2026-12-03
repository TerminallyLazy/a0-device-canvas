import asyncio
import base64
import json
import math
from urllib.parse import urlencode

import aiohttp
from helpers.ws import WsHandler
from usr.plugins.device_canvas.helpers import runtime


class Viewer:
    def __init__(self, handler, sid, chat, session, view, text_frames):
        self.handler, self.sid = handler, sid
        self.chat, self.session, self.view = chat, session, view
        self.text_frames = text_frames
        self.ios = session["device"]["platform"] == "ios"
        self.input = None
        self.admitted = False
        self.ready = asyncio.Event()
        self.ready.set()
        self.sequence = 0
        self.task = None
        self.orientation = "portrait"

    async def emit(self, event, **data):
        await self.handler.emit_to(self.sid, "devices_" + event, {"view": self.view, **data})

    async def frame(self, kind, packet):
        await asyncio.wait_for(self.ready.wait(), 12)
        self.ready.clear()
        self.sequence += 1
        payload = base64.b64encode(packet).decode("ascii") if self.text_frames else packet
        await self.emit("frame", format=kind, packet=payload, seq=self.sequence)

    async def jpeg(self, client, params):
        async with client.get("http://device/frames", params=params) as response:
            response.raise_for_status()
            reader = aiohttp.MultipartReader.from_response(response)
            while part := await reader.next():
                buf = bytearray()
                while chunk := await part.read_chunk(65536):
                    buf.extend(chunk)
                    if len(buf) > runtime.MAX_MEDIA:
                        raise ValueError("Device frame is too large.")
                if buf.startswith(b"\xff\xd8"):
                    await self.frame("jpeg", bytes(buf))
            raise ValueError("The video stream ended.")

    async def messages(self):
        async for message in self.input:
            if message.type == aiohttp.WSMsgType.BINARY:
                pkt = message.data
                if self.ios and pkt:
                    if pkt[0] == 0x83:
                        self.admitted = True
                        await self.emit("state", input=True)
                    elif pkt[0] == 0x82:
                        info = json.loads(pkt[1:])
                        self.orientation = info.get("orientation", "portrait")
                        await self.emit("state", orientation=self.orientation)
                elif not self.ios:
                    await self.frame("semu", pkt)
            elif message.type == aiohttp.WSMsgType.TEXT and not self.ios:
                try:
                    if json.loads(message.data).get("type") == "video-session":
                        await self.emit("state", reset=True)
                except ValueError:
                    continue
        raise ValueError("Device input disconnected.")

    async def run(self):
        try:
            socket_path = await asyncio.to_thread(runtime.ensure_tunnel)
            params = runtime.device_args(self.session)
            timeout = aiohttp.ClientTimeout(total=None, sock_connect=8, sock_read=45)
            async with aiohttp.ClientSession(connector=aiohttp.UnixConnector(path=str(socket_path)), timeout=timeout) as client:
                async with client.ws_connect("http://device/input", params=params, max_msg_size=runtime.MAX_MEDIA) as ws:
                    self.input = ws
                    if not self.ios:
                        self.admitted = True
                        await self.emit("state", input=True)
                        await ws.send_json({"type":"reset-video","ack":False})
                    jobs = [asyncio.create_task(self.messages()), asyncio.create_task(self.guard())]
                    if self.ios:
                        jobs.append(asyncio.create_task(self.jpeg(client, params)))
                    try:
                        done, _ = await asyncio.wait(jobs, return_when=asyncio.FIRST_COMPLETED)
                        for task in done:
                            task.result()
                    finally:
                        for task in jobs:
                            task.cancel()
                        await asyncio.gather(*jobs, return_exceptions=True)
        except (ValueError, OSError, aiohttp.ClientError, TimeoutError) as exc:
            await self.emit("state", error=str(exc)[:220] or "Viewer timed out.")
        finally:
            self.input = None
            self.admitted = False

    async def guard(self):
        while True:
            await asyncio.sleep(1)
            await asyncio.to_thread(runtime.selection, self.chat, self.session["handle"])

    async def send_input(self, data):
        if not self.admitted or self.input is None:
            raise ValueError("Device input is connecting.")
        kind = data.get("kind")
        if kind == "reset" and not self.ios:
            return await self.input.send_json({"type":"reset-video","ack":False})
        if kind == "touch" and data.get("phase") in ("begin","move","end"):
            x,y = float(data["x"]),float(data["y"])
            if not (math.isfinite(x) and math.isfinite(y) and 0 <= x <= 1 and 0 <= y <= 1):
                raise ValueError("Touch is outside the screen.")
            phase = data["phase"]
            if self.ios:
                tag, body = 3, {"type":phase,"x":x,"y":y}
            else:
                return await self.input.send_json({"type":"touch","action":{"begin":"down","move":"move","end":"up"}[phase],"x":x,"y":y})
        elif kind == "button" and data.get("button") in ("home","back","recents"):
            button = data["button"]
            if not self.ios:
                return await self.input.send_json({"type":button})
            if button == "back":
                raise ValueError("iOS has no Back hardware button.")
            tag, body = 4, {"button":"app_switcher" if button=="recents" else button}
        elif kind == "rotate" and self.ios and data.get("orientation") in ("landscape_left","landscape_right","portrait_upside_down","portrait"):
            tag, body = 7, {"orientation":data["orientation"]}
        elif kind == "key" and self.ios and type(data.get("usage")) is int and 4 <= data["usage"] <= 231 and data.get("phase") in ("down","up"):
            tag, body = 6, {"type":data["phase"],"usage":data["usage"]}
        elif kind == "text" and not self.ios and isinstance(data.get("text"),str) and len(data["text"].encode()) <= 300:
            return await self.input.send_json({"type":"text","text":data["text"]})
        elif kind == "key" and not self.ios and data.get("usage") in (66,67):
            return await self.input.send_json({"type":"key","keycode":data["usage"]})
        else:
            raise ValueError("Unsupported device input.")
        await self.input.send_bytes(bytes([tag])+json.dumps(body).encode())


class WsDevices(WsHandler):
    viewers = {}

    async def on_disconnect(self, sid):
        viewer = self.viewers.pop(sid,None)
        if viewer:
            viewer.task.cancel()

    async def process(self, event, data, sid):
        if event not in {"devices_subscribe","devices_unsubscribe","devices_ack","devices_input"}:
            return None
        try:
            view = data.get("view")
            if not isinstance(view,str) or not 1 <= len(view) <= 80:
                raise ValueError("Invalid viewer.")
            current = self.viewers.get(sid)
            if event == "devices_subscribe":
                selected = await asyncio.to_thread(runtime.selection, data.get("chat"), data.get("handle"))
                await self.on_disconnect(sid)
                current = Viewer(self,sid,data["chat"],selected,view,data.get("text_frames") is True)
                self.viewers[sid] = current
                current.task = asyncio.create_task(current.run())
            elif current and current.view == view:
                if event == "devices_unsubscribe":
                    await self.on_disconnect(sid)
                elif event == "devices_ack" and data.get("seq") == current.sequence:
                    current.ready.set()
                elif event == "devices_input":
                    await asyncio.to_thread(runtime.selection,current.chat,current.session["handle"])
                    await current.send_input(data)
            return {"ok":True}
        except (ValueError, KeyError, TypeError, OSError) as exc:
            return {"error":str(exc)}

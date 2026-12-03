from flask import Response

from helpers.api import ApiHandler
from usr.plugins.device_canvas.helpers import pairing, runtime


class CompanionSetup(ApiHandler):
    """Redeem a short-lived, one-use installer. Only the signed-in setup UI can issue it."""

    @classmethod
    def requires_auth(cls):
        return False

    async def process(self, input, request):
        runtime.enabled()
        script = None
        if request.content_length == 32:
            script = pairing.redeem(request.get_data(as_text=True))
        body = script or "This setup command expired or was already used. Copy a fresh command from Devices.\n"
        return Response(body, status=200 if script else 404, mimetype="text/plain",
                        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})

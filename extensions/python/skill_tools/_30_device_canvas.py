from helpers.extension import Extension
from helpers.skill_tools import SkillTool


def device_tool(**kwargs):
    from usr.plugins.device_canvas.helpers.device_tool import DeviceTool
    return DeviceTool(**kwargs)


class DeviceCanvasTools(Extension):
    def execute(self, bindings, **kwargs):
        bindings["device_canvas"] = SkillTool("device_canvas", "device-control", device_tool)

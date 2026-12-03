from helpers.extension import Extension
from helpers import tool_policy
from usr.plugins.device_canvas.helpers import runtime


class DeviceWorkflow(Extension):
    def execute(self, system_prompt, **kwargs):
        if self.agent and runtime.authority(self.agent) and tool_policy.resolve_tool(self.agent, "skills_tool", action="load").allowed:
            system_prompt.append(
                "For mobile development that calls for running, debugging, or checking an iOS, Android, "
                "or Expo app, load the device-control skill. Open the requested platform, launch the app, "
                "inspect the screen, interact, and verify changes. Your subagents may use this same skill "
                "within the chat's device permission. Include the intended platform, app and verification "
                "task when delegating. For code-only work, use a device only if the task calls for it."
            )

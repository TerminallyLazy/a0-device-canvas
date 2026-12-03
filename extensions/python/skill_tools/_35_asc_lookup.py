from helpers.extension import Extension
from helpers.skill_tools import SkillTool


def make_lookup(**kwargs):
    from usr.plugins.device_canvas.helpers.asc_lookup import AscLookup
    return AscLookup(**kwargs)


class AppStoreLookupBinding(Extension):
    def execute(self, bindings, **kwargs):
        bindings["asc_lookup"] = SkillTool(
            "device_canvas", "asc-cli-usage", make_lookup,
            legacy_denials=("plugin:app_store_connect:asc_lookup",),
        )

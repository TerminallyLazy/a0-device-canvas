"""Select a simulator from the paired host using explicit requests and project evidence."""
import json
from pathlib import Path
from helpers import projects


def project_platform(actor):
    name = projects.get_context_project_name(actor.context)
    if not name:
        return None
    root = Path(projects.get_project_folder(projects.validate_project_name(name)))
    platforms = set()
    if any(root.glob("*.xcodeproj")) or any(root.glob("*.xcworkspace")) or (root / "ios").is_dir():
        platforms.add("ios")
    if any((root / path).exists() for path in ("settings.gradle", "settings.gradle.kts", "android")):
        platforms.add("android")
    config = root / "app.json"
    if not platforms and config.is_file() and config.stat().st_size < 256000:
        try:
            declared = json.loads(config.read_text()).get("expo", {}).get("platforms", [])
            platforms.update(p for p in ("ios", "android") if p in declared)
        except (ValueError, AttributeError, TypeError):
            pass
    return next(iter(platforms)) if len(platforms) == 1 else None


def choose(devices, data, preferred, actor):
    platform, device_id, name = (str(data.get(k) or "").strip() for k in ("platform", "id", "name"))
    if platform and platform not in {"ios", "android"}:
        raise ValueError("Choose ios or android.")
    if not platform and not device_id and not name:
        platform = project_platform(actor)
    candidates = [d for d in devices if (not platform or d["platform"] == platform)
                  and (not device_id or d["id"] == device_id)
                  and (not name or d["name"].casefold() == name.casefold())]
    if not candidates:
        raise ValueError("No matching simulator or emulator. Use list to see the available devices.")
    for selected in preferred:
        for d in candidates:
            if selected and selected["device"]["id"] == d["id"] and selected["device"]["platform"] == d["platform"]:
                return d
    if len(candidates) == 1:
        return candidates[0]
    running = [d for d in candidates if d.get("booted")]
    if len(running) == 1 and len({d["platform"] for d in candidates}) == 1:
        return running[0]
    return {"needs_selection": True, "candidates": candidates,
            "message": "Choose a target by id and platform. Ask the user when their request leaves multiple targets equally suitable."}

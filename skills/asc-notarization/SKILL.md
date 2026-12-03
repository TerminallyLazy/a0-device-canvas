---
name: asc-notarization
description: Archive, sign, submit for notarization and staple a Developer ID macOS artifact.
license: MIT
---
# macOS notarization

Use an authorized macOS destination with Xcode, the intended Developer ID identity and a configured notarization profile. Confirm the artifact path and signature. Submit the exact archive when requested, save its submission ID, poll it and inspect the rejection log if needed. Report acceptance and stapling verification separately.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-notarization`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

---
name: asc-screenshot-resize
description: Validate and resize screenshots using the size catalog from asc and the selected display class.
license: MIT
---
# App Store screenshot dimensions

Run `asc screenshots sizes` on the CLI destination. Inspect orientation, dimensions and alpha. Preserve the originals and aspect ratio, writing resized exports to a separate directory. The reference uses macOS `sips`; an available image processor on Linux can perform the same operation. Validate each output against the requested Apple display class.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-screenshot-resize`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

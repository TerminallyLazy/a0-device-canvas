---
name: asc-shots-pipeline
description: Capture, check, frame and prepare App Store screenshots using Device Canvas or an authorized Mac.
license: MIT
---
# Simulator screenshots for the store

For capture in the sidebar, load `device-control`, open the requested iOS simulator, launch the app, navigate to each approved screen and capture a screenshot. Each subagent opens its own handle and coordinates shared-device input. Copy the returned chat media through an authorized file transfer to the workspace used for framing, and verify its dimensions. A UI preview or Android image cannot establish iOS store-image acceptance. For an authorized Mac with a scripted capture setup, the reference also covers AXe plans. Validate the final set by locale and display class before an authorized upload.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-shots-pipeline`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

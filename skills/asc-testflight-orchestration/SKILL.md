---
name: asc-testflight-orchestration
description: Manage beta groups, tester access, What to Test notes and distribution of a specific processed build.
license: MIT
---
# TestFlight distribution

Load `asc-cli-usage` for native build or group lookups. Resolve the app, platform, version, build number and requested audience. Check processing, export compliance and external beta review where relevant. Uploading the IPA, assigning a group, inviting testers and sending notifications are distinct actions. Verify the actual build-to-group relationship before reporting tester availability.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-testflight-orchestration`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

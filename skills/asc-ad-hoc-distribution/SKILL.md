---
name: asc-ad-hoc-distribution
description: Plan, publish and verify ad hoc IPA installs for a registered device list through caller-owned storage.
license: MIT
---
# Private iOS distribution

Match the archive, App ID, device list and storage destination. Run `asc distribute plan` in the prepared signing environment. Retain the plan hash, device/profile changes and proposed object keys. Apply only the authorized hash. On interruption inspect the existing distribution record before resuming. Verify the manifest and install link separately from a physical-device install.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-ad-hoc-distribution`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

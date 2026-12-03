---
name: asc-build-lifecycle
description: Find an uploaded build, monitor processing, and preview or apply a requested build expiration.
license: MIT
---
# Build processing and retention

For a quick inventory, load `asc-cli-usage` and call `asc_lookup` with `action=builds` and the app ID. Match platform, marketing version and build number. Follow the build ID through processing and report its actual state. For retention, preview the affected builds and verify the authorized set before expiring. Upload, processing and TestFlight group assignment have separate receipts.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-build-lifecycle`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

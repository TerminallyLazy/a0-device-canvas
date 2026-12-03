---
name: asc-id-resolver
description: Resolve app, build, group, version and digital-goods identifiers from names and bundle IDs.
license: MIT
---
# Resolve App Store Connect IDs

For apps, builds, versions or TestFlight groups, load `asc-cli-usage` and use `asc_lookup`. Match the owning team, exact bundle ID, platform, marketing version or build number. For larger result sets use full CLI pagination. Preserve the resource type beside each ID. If two records still match, resolve the ambiguity before a write.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-id-resolver`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

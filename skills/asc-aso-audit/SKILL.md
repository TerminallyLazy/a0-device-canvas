---
name: asc-aso-audit
description: Audit exported store metadata for keyword waste, locale issues and discoverability gaps.
license: MIT
---
# App Store search optimization

Read `references/aso_rules.md` with `skills_tool`. Audit the target version and locales in the project’s `metadata/` tree. Report findings with the source field and a suggested edit. Use Astro data only if its MCP connection is available and scoped to this app. The offline metadata audit can run independently.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-aso-audit`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

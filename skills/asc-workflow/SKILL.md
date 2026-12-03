---
name: asc-workflow
description: Author, validate, run and resume repository-local asc workflow definitions.
license: MIT
---
# App Store Connect automation workflows

Inspect `.asc/workflow.json`, hooks, commands and environment references before execution; these workflows run shell code. Validate the graph locally. Pass only the credentials required for the requested trusted steps. Use outputs and run state when resuming so prior uploads, invitations or submissions are reconciled before any retry.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-workflow`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

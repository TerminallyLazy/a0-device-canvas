---
name: asc-release-flow
description: Stage a version, upload a signed artifact or submit a prepared App Store release for review.
license: MIT
---
# App Store releases

Bind the team, app, platform, version, build and requested endpoint of the release. Use `asc-submission-health` for readiness. Dry-run staging when supported, then execute the authorized step. Record the artifact, upload/build ID, processing state and review submission ID as they become available. For a multi-item submission read `references/multi-item-submissions.md`. A subordinate preparing metadata can return the diff to the release owner.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-release-flow`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

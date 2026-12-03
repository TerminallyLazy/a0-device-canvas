---
name: asc-app-create-ui
description: Create an app record in the App Store Connect web interface using Agent Zero’s browser.
license: MIT
---
# Create an App Store app record

Load `browser-automation` and choose a visible session the user can operate for Apple sign-in and two-factor authentication. Resolve the team, bundle ID, SKU, platforms, language and access setting. Check for an existing record. Fill the New App form. When creation is authorized, submit once and look up the resulting numeric app ID. After a timeout check for an existing record before retrying.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-app-create-ui`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

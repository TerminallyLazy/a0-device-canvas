---
name: asc-signing-setup
description: Manage bundle IDs, capabilities, certificates, profiles and isolated signing identities.
license: MIT
---
# Apple signing and provisioning

Inventory the team, bundle ID, required capabilities, target devices and existing profiles before changing signing assets. Keep key generation and identities in the authorized signing environment. Reconcile only the intended records, record expiration dates and verify the signed product. Keep private keys, exported identities, profile contents and passphrases out of model messages.

Read `workflow.md` with `skills_tool` (`action=read_file`, `skill_name=asc-signing-setup`) for the commands and examples. Use `asc-cli-usage` for Agent Zero credentials, CLI setup and execution destinations.

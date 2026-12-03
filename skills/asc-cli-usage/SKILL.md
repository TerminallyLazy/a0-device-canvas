---
name: asc-cli-usage
description: Use App Store Connect in Agent Zero. Check the CLI and credential setup, look up Apple apps, builds, versions and TestFlight groups, or choose a specialized release skill.
license: MIT
allowed-tools:
  - asc_lookup
metadata:
  tool:
    name: asc_lookup
    parameters:
      type: object
      additionalProperties: false
      required: [action]
      properties:
        action: {type: string, enum: [status, apps, builds, versions, groups]}
        app: {type: string, description: "Numeric App Store Connect app ID for builds, versions or groups."}
        bundle_id: {type: string, description: Optional exact bundle ID for apps.}
        limit: {type: integer, minimum: 1, maximum: 50, default: 10}
---
# App Store Connect in Agent Zero

Use `asc_lookup` for a read-only first page. `status` checks the installed binary and reports missing credential names without contacting Apple. For example, call `{"action":"apps","bundle_id":"com.example.app"}`, then `{"action":"builds","app":"1234567890","limit":5}` with the numeric ID actually returned. A configured key is verified only when an authenticated read succeeds. If `more_available` is true, use the full CLI for pagination before claiming that a list is complete.

For setup, direct the user to **Devices → App Store Connect**. They select where the connection applies, paste the Apple team’s Issuer ID and choose their .p8 file. Device Canvas reads the Key ID from Apple’s filename, verifies access and saves the credentials in Agent Zero Secrets. Keep private key material out of chat. Each subagent loads this skill in its own context.

## Run a full CLI workflow

1. Search or load the relevant `asc-*` skill with `skills_tool`. Read its `workflow.md` with `action=read_file` and the owning skill’s name. Those files contain examples; substitute verified IDs, filenames and locales.
2. Use `code_execution_tool` with `runtime=terminal` in the project’s authorized sandbox for CLI commands. Use the same destination, session and working directory for follow-up commands. Xcode, signing identities and Apple Account sessions may live on a connected Mac. Use that destination when it is available and authorized for the task. Device Canvas pairing grants device access only.
3. Check `asc version` and leaf `--help` in that destination. The plugin provisions its own pinned CLI for the native tool. In a separate sandbox run `sh /a0/usr/plugins/device_canvas/skills/asc-cli-usage/install.sh` if that path is readable. Otherwise read `install.sh` with `skills_tool` and pass its contents through a single-quoted heredoc to `sh` in the target. It installs the checksum-verified binary under `$HOME/.local/share/a0-asc/bin`. Use its absolute path or prepend that directory to the session’s PATH. A host install is optional when its existing CLI supports the required commands.
4. Shell workflows use a profile, environment, or private key file deliberately provisioned in that destination. A path on the Mac and a key stored for `asc_lookup` do not automatically appear in a sandbox. For the shell-auth options read `workflow.md`. Keep .p8 files, signing identities and tokens out of project artifacts, transcripts and shell history. Use a trusted interactive session for Apple Account sign-in or 2FA.
5. Inspect the target and current state. Use previews where provided and carry out only the operations the user authorized. Sending invitations, assigning testers, changing prices or Ads spend, uploading and submitting for review have distinct effects. On a timeout, read the remote state by its existing resource ID before retrying.

For an offline smoke check, run `asc screenshots sizes --display-type APP_IPHONE_65 --output json`. For API discovery, run `asc search "submit app for review"`. Both work without an Apple account.

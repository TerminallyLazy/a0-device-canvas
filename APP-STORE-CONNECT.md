# App Store Connect for Agent Zero

Device Canvas includes 26 ASC CLI workflows for Agent Zero v3. Ask your agent to find a processed build, check why a submission is blocked, prepare localized screenshots, reconcile subscriptions or draft What’s New. Agents and subagents discover the individual skills through the native skill catalog.

## Install and connect

Open **Devices → App Store Connect**, or **Settings → Plugins → Device Canvas → Manage connection**. Select the project where agents should use the key, or choose **All chats on this Agent Zero**.

1. Choose **Open Team Keys**. In Apple’s **Users and Access → Integrations → Team Keys**, an Account Holder or Admin can create a team key and select its role. Copy the **Issuer ID** and download the private key once. An existing key file also works.
2. Paste the issuer ID and choose the downloaded `.p8` file. The form fills the key ID from Apple’s filename. If the file was renamed, copy the Key ID from the same row in Apple’s portal.
3. Select **Verify and save**. Device Canvas verifies a signed, read-only request for one app before storing the key. Failed verification leaves the existing connection available.

[Apple’s team key instructions](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/)

The native lookup uses `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_PRIVATE_KEY_B64` from Agent Zero Secrets. The form handles the encoding. Existing manually configured secrets also work. The pinned `asc` 7.12.0 CLI downloads on its first use and its SHA-256 is verified. The native tool supports Linux and macOS on ARM64 or x86-64.

Ask the agent to find an app by bundle ID or list its TestFlight groups. The native tool supports paged app, build, version and group lookups. The bundled release skills describe distribution and submission workflows.

## Workflows

| Area | Included skills |
| --- | --- |
| Discovery and automation | CLI usage, ID resolution, repo-local workflows, browser-based app record creation |
| Build and distribute | Xcode builds, signing, build lifecycle, TestFlight, ad hoc distribution, macOS notarization |
| App Review | Release staging and submission, submission health, in-app events |
| Storefront and screenshots | Metadata sync, localization, What’s New, ASO audit, screenshot capture and resize |
| Products and business | Subscription localization, territory pricing, RevenueCat reconciliation, Apple Ads |
| Reporting and contributions | Analytics reports, crash triage, Wall of Apps submission |

Full workflows use Agent Zero’s Code Execution tool in the selected sandbox or on an authorized connected host. The CLI setup script is available inside the CLI usage skill. For an authorized CLI workflow in a trusted Bash sandbox, the agent can reuse your saved connection through Agent Zero’s secret aliases for that command. A connected Mac can use its own Apple profile. Xcode workflows require a suitable build machine. The bundled device-control skill supports agent-driven capture on a paired simulator. Browser automation, RevenueCat and Astro use their respective configured integrations.

Each workflow has a short Agent Zero entry point and a detailed command reference, both included in the ZIP. Examples use demonstration values. Uploading, processing, assigning a group and submitting for review are tracked separately. For example, “draft French release notes” ends with a local draft, while “assign processed build 42 to our Internal QA group” includes a readback of that assignment.

Adapted from the MIT-licensed ASC CLI skills at revision `13194595ab6e438f3d2695101d654510c527731d`. The CLI is downloaded from its own release. [Reference skills](https://github.com/rorkai/app-store-connect-cli-skills/tree/13194595ab6e438f3d2695101d654510c527731d) · [CLI release](https://github.com/rorkai/App-Store-Connect-CLI/releases/tag/7.12.0) · [ASC skills license](LICENSE-ASC-skills)

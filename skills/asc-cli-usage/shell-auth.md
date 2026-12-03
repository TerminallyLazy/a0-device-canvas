# Use the saved project connection in a sandbox

For a CLI operation beyond the native lookup, use Agent Zero’s Code Execution tool in the trusted project sandbox where the user authorized this Apple identity. Keep the target, file paths and command in the same session. The CLI receives credentials for one process. On another host use its configured profile unless the user intends to share the key with that host.

Start a dedicated Bash session with a separate terminal tool call. This disables tracing, terminal echo and history before the shell receives any credential-bearing input.

```bash
set +x
set +o history
unset HISTFILE
stty -echo
```

Send the following as a second terminal call in the same session. Agent Zero substitutes the three placeholders from the current chat’s secrets. Use the exact placeholders even when delegating. Replace the final command arguments with the intended, authorized operation. This read-only example lists a single app.

```bash
# Run the approved App Store Connect operation with the current project's saved team key.
ASC_BYPASS_KEYCHAIN=1 \
ASC_KEY_ID='§§secret(ASC_KEY_ID)' \
ASC_ISSUER_ID='§§secret(ASC_ISSUER_ID)' \
ASC_PRIVATE_KEY_B64='§§secret(ASC_PRIVATE_KEY_B64)' \
"$HOME/.local/share/a0-asc/bin/asc" apps list --limit 1 --output json
```

Use the pinned binary from the CLI usage skill, or the verified executable on that destination. Keep the assignments attached to the individual CLI command and reset this dedicated session when finished. Apple Ads, RevenueCat and Developer ID signing use their own credentials.

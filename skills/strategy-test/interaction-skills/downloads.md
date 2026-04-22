**Purpose:** Handling file downloads from MicroStrategy surfaces (report export, log export, etc.) via `playwright-cli`.
**Related:** [./uploads.md](./uploads.md), [./session-handling.md](./session-handling.md)

## Default pattern

```bash
# Trigger the download action (export, save-as, etc.) via the UI
playwright-cli click <ref-to-export-button>

# playwright-cli has no built-in download subcommand.
# Monitor via: playwright-cli network (lists all requests since page load)
# Or intercept the download event via: playwright-cli run-code "<js to hook download>"
```

## Long downloads and session expiry

Large exports may span the 30-minute session timeout and fail with 401. See [./session-handling.md](./session-handling.md). For very large files, trigger the export via the API (if available) with a fresh auth token.

## TODO

- [ ] Exact playwright-cli download command verified against the installed version.
- [ ] Recipes for specific exports: report CSV/XLSX, audit logs, dossier PDF.
- [ ] Verifying the downloaded file contents without opening it in a viewer.

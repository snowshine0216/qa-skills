**Purpose:** Handling file downloads from MicroStrategy surfaces (report export, log export, etc.) via `playwright-cli`.
**Related:** [./uploads.md](./uploads.md), [./session-handling.md](./session-handling.md)

## Default pattern

```bash
# Trigger the download action (export, save-as, etc.) via the UI
playwright-cli click <ref-to-export-button>

# Check playwright-cli --help for download/save-download subcommands.
# Most downloads are triggered programmatically — look for a download event
# in the browser's network activity rather than querying DOM for a[download].
```

(Exact download-handling command depends on playwright-cli version. Use `playwright-cli --help` to find `download` / `save-download` subcommands if present.)

## Long downloads and session expiry

Large exports may span the 30-minute session timeout and fail with 401. See [./session-handling.md](./session-handling.md). For very large files, trigger the export via the API (if available) with a fresh auth token.

## TODO

- [ ] Exact playwright-cli download command verified against the installed version.
- [ ] Recipes for specific exports: report CSV/XLSX, audit logs, dossier PDF.
- [ ] Verifying the downloaded file contents without opening it in a viewer.

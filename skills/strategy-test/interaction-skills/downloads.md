**Purpose:** Handling file downloads from MicroStrategy surfaces (report export, log export, etc.) via `playwright-cli`.
**Related:** [./uploads.md](./uploads.md), [./session-handling.md](./session-handling.md)
## Capture Library exports (xlsx/pdf/csv) via `playwright-cli run-code --filename=.playwright-cli/dl.js` arming page.waitForEvent('download') then dl.saveAs(abs); snippet file must live under repo root but saveAs target can be anywhere

```text
async (page) => { const p=page.waitForEvent('download',{timeout:90000}); await page.locator('[data-qa=export-btn]').click(); const dl=await p; await dl.saveAs('/abs/out/'+dl.suggestedFilename()); return {file: dl.suggestedFilename()}; }
```

Evidence: playwright-cli has NO download subcommand, but `playwright-cli run-code --filename=<file-inside-repo-root>` accepts an `async (page) => {...}` function with full Playwright API. Captured the Export-to-Excel download by arming page.waitForEvent('download') BEFORE clicking Export, then dl.saveAs(absoluteTargetPath). The --filename path is sandboxed to the repo root (allowed roots: .playwright-cli and repo root), so write the snippet to .playwright-cli/<name>.js. saveAs CAN write to an absolute path OUTSIDE the repo (the output run dir) - only the SNIPPET file is sandboxed, not the saveAs target.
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

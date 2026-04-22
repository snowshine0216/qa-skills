**Purpose:** Attach `playwright-cli` to the user's already-running Chrome via CDP — the default entry point for every strategy-test scenario.
**Related:** [../SKILL.md](../SKILL.md), [./login.md](./login.md)

## Default attach

```bash
playwright-cli attach --cdp=chrome
```

Reuses the user's running Chrome process. No separate browser launch. Any open tabs and the user's session cookies remain available.

## On failure

1. Check Chrome is running with remote debugging enabled. Chrome 144+ serves `DevToolsActivePort` (not `/json/version` on `chrome://inspect/#remote-debugging`).
2. If Chrome is running without remote-debugging, the user must restart with `--remote-debugging-port=9222` (or an equivalent port).
3. If the attach hangs, Chrome may be showing an `Allow` dialog for CDP access — tell the user to approve it.
4. On macOS, if Chrome is already running, the user's normal profile may be behind a profile picker; tell them to pick the profile first, then approve CDP.

If attach still fails after these steps, report the exact error from `playwright-cli` and stop. Do not launch a separate Chrome — it would have no session cookies and would force the user to log in again.

## TODO

- [ ] Fallback to a separate launched browser when CDP isn't available (only if explicitly requested by the caller).
- [ ] Link-safety rule: when following a link from email / messages, prefer browser-MCP or verify URL first — tie this in once we have a concrete recipe.

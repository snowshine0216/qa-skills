# UX Evidence Pre-flight

When Phase 1 of `qa-plan-orchestrator` needs to gather browser-based UX evidence,
use `playwright-cli` CDP attach as the **only** browser capture method. MCP Chrome
extension tools (`mcp__Claude_in_Chrome`, `mcp__computer-use`) are not used —
they block for 300 s when the daemon is absent.

---

## Playwright CDP attach (≤ 10 s)

```bash
bash skills/playwright-cli/scripts/run.sh attach --cdp=chrome
```

- **Timeout budget:** 10 seconds.
- **Success:** Chrome responds over DevTools Protocol → proceed with browser screenshot capture.
- **Failure / timeout:** log `BROWSER_CAPTURE_UNAVAILABLE` and continue Phase 1 without browser screenshots.

> Chrome must be running with `--remote-debugging-port=9222` (or equivalent).
> No extension required.

---

## Decision Matrix

| Tool | Budget | On success | On failure |
|------|--------|-----------|------------|
| `playwright-cli attach --cdp=chrome` | 10 s | capture screenshots | log `BROWSER_CAPTURE_UNAVAILABLE`, continue without browser screenshots |

---

## Why this matters

Without this check, a missing Chrome extension or unstarted computer-use daemon
causes `mcp__computer-use__request_access` to block for its full 300-second default
timeout — **stalling Phase 1 entirely**. The `playwright-cli` CDP path fails fast
(≤ 10 s) and lets Phase 1 continue with the remaining source-family agents.

# UX Evidence Pre-flight

When Phase 1 of `qa-plan-orchestrator` needs to gather browser-based UX evidence,
use `playwright-cli` CDP attach as the **only** browser capture method. MCP Chrome
extension tools (`mcp__Claude_in_Chrome`, `mcp__computer-use`) are not used —
they block for 300 s when the daemon is absent.

---

## 2-Step Pre-flight Ladder

### Step 1 — Playwright CDP attach (≤ 10 s)

```bash
bash skills/playwright-cli/scripts/run.sh attach --cdp=chrome
```

- **Timeout budget:** 10 seconds.  
- **Success:** Chrome responds over DevTools Protocol → proceed with browser screenshot capture.  
- **Failure / timeout:** log `BROWSER_CAPTURE_UNAVAILABLE` and fall through to Step 2.

> Chrome must be running with `--remote-debugging-port=9222` (or equivalent).
> No extension required.

---

### Step 2 — Figma sub-agent only (canonical fallback)

If Step 1 fails, spawn only the Figma sub-agent (no browser capture).
The Figma API sub-agent provides design specs without a live browser session.
This path is always available and **must never be skipped**.

```
Phase 1 continues with: jira, confluence, github, figma sub-agents.
Browser-based screenshot capture is OMITTED.
```

**⚠️ Figma failure alerting (REQUIRED):** If the Figma sub-agent fails to
retrieve screenshots or design data (API error, expired token, missing
`FIGMA_API_TOKEN`), it **must not fail silently**. Log:

```
FIGMA_SCREENSHOT_FAILED: <error message>
```

and set `run.missing_phase1_artifacts` accordingly so the operator can see the
gap in coverage. Never suppress a Figma retrieval error.

---

## Decision Matrix

| Step | Tool | Budget | On success | On failure |
|------|------|--------|-----------|------------|
| 1 | `playwright-cli attach --cdp=chrome` | 10 s | capture screenshots | → Step 2 + log BROWSER_CAPTURE_UNAVAILABLE |
| 2 | Figma sub-agent (API) | unlimited | design specs + screenshots | log FIGMA_SCREENSHOT_FAILED, set missing_phase1_artifacts |

---

## Why this matters

Without this ladder, a missing Chrome extension or unstarted computer-use daemon
causes `mcp__computer-use__request_access` to block for its full 300-second default
timeout — **stalling Phase 1 entirely**.  The 30-second cap in Step 2 limits the
worst-case penalty to 35 s total (5 s + 30 s) before falling back to Figma.

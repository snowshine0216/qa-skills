# UX Evidence Pre-flight Probe Sequence

When Phase 1 of `qa-plan-orchestrator` needs to gather UX/Figma evidence via a
connected browser, two MCP tool families are involved:

- **`mcp__Claude_in_Chrome`** — list and attach to an already-running Chrome session
- **`mcp__computer-use`** — request OS-level screen/input access for computer-use flows

Both tools can silently block for 300 s if the underlying daemon is not running.
Use this 4-step ladder to probe availability quickly and fall back gracefully.

---

## 4-Step Pre-flight Ladder

### Step 1 — Chrome session probe (≤ 5 s)

```tool_call
mcp__Claude_in_Chrome__list_connected_browsers
```

- **Timeout budget:** 5 seconds.  
- **Success:** returns a non-empty list of browser sessions → proceed to Step 2.  
- **Failure / empty / timeout:** skip Steps 2–3; go straight to Step 4.

---

### Step 2 — Computer-use access request (≤ 30 s, **not** 300 s)

```tool_call
mcp__computer-use__request_access
args: { "application": "Google Chrome" }
```

- **Timeout budget:** 30 seconds.  
- **Success:** access granted → use `mcp__computer-use` for screenshot capture.  
- **Failure / timeout:** fall through to Step 3.

> **Why 30 s?** The default MCP timeout is 300 s. Set an explicit 30-second deadline
> when invoking this tool so a missing daemon does not stall the entire Phase 1.

---

### Step 3 — Playwright CDP attach (workaround)

If Steps 1–2 both failed but Chrome is running, try attaching via the
`playwright-cli` skill with the `--attach-cdp=chrome` flag:

```bash
bash skills/playwright-cli/scripts/run.sh attach --cdp=chrome
```

This bypasses the MCP layer entirely and connects directly over Chrome's
DevTools Protocol. Useful when `Claude in Chrome` extension is not installed.

---

### Step 4 — Figma sub-agent only (canonical fallback; never blocks the run)

If all browser-connection attempts fail, spawn only the Figma sub-agent
(no browser capture). The Figma API sub-agent provides design specs without
needing a live browser session. This path is always available and **must never
be skipped** — it is the canonical evidence source for UX verification.

```
Phase 1 continues with: jira, confluence, github, figma sub-agents.
Browser-based screenshot capture is OMITTED.
```

---

## Decision Matrix

| Step | Tool | Budget | On success | On failure |
|------|------|--------|-----------|------------|
| 1 | `mcp__Claude_in_Chrome__list_connected_browsers` | 5 s | → Step 2 | → Step 4 |
| 2 | `mcp__computer-use__request_access` | 30 s | capture screenshots | → Step 3 |
| 3 | `playwright-cli attach --cdp=chrome` | 10 s | capture screenshots | → Step 4 |
| 4 | Figma sub-agent (API) | unlimited | design specs only | (never fails) |

---

## Why this matters

Without this ladder, a missing Chrome extension or unstarted computer-use daemon
causes `mcp__computer-use__request_access` to block for its full 300-second default
timeout — **stalling Phase 1 entirely**.  The 30-second cap in Step 2 limits the
worst-case penalty to 35 s total (5 s + 30 s) before falling back to Figma.

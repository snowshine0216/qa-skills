# UX Evidence Pre-flight

When Phase 1 of `qa-plan-orchestrator` needs to gather browser-based UX evidence,
use `playwright-cli` CDP attach as the **only** browser capture method. MCP Chrome
extension tools (`mcp__Claude_in_Chrome`, `mcp__computer-use`) are not used —
they block for 300 s when the daemon is absent.

> **Figma and other authenticated sites require a real logged-in Chrome session.**
> A fresh headless browser has no auth cookies and will receive HTTP 403 / login redirects.
> Stage 1 (CDP attach) is the only path that works for these sites.

---

## Pre-requisite: Start Chrome with remote debugging

Before running the orchestrator, open Chrome with the CDP port exposed:

```bash
# macOS
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 --no-first-run --no-default-browser-check 2>/dev/null &

# Verify CDP endpoint is up (wait a few seconds for Chrome to start)
curl -s http://localhost:9222/json/version | python3 -m json.tool
```

Then **log into Figma** (or any other auth-gated site) in that Chrome window before triggering the agent.

---

## Playwright capture flow

Use the `playwright-cli` binary directly (available in PATH via nvm). Two-stage flow:

### Stage 1 — Attach to running Chrome via CDP (≤ 10 s)

**Always use the `--cdp` flag with the explicit endpoint URL** — do NOT use `playwright-cli attach chrome` (that form requires a named Playwright session, not a CDP endpoint, and will fail with `connect ENOENT chrome`).

```bash
# Step 0: verify CDP endpoint exists before attaching
curl -s http://localhost:9222/json/version || echo "CDP_NOT_AVAILABLE"

# Step 1: attach via CDP
playwright-cli attach --cdp http://localhost:9222
```

- **Timeout budget:** 10 seconds.
- **Success:** attached → run `playwright-cli goto <figma_url>`, then capture.
- **Failure / timeout for Figma:** write the `BROWSER_CAPTURE_UNAVAILABLE` notification (see [Figma attach-failure notification](#figma-attach-failure-notification) below) and **stop**. Do not proceed to Stage 2 — `playwright-cli open` cannot reach Figma. For non-auth-gated source families only, Stage 2 may be attempted.

### Stage 2 — Open new browser session (NOT for Figma)

```bash
playwright-cli open <public_url>
```

- Opens a new headless tab. **Forbidden for Figma URLs** — CloudFront blocks the anonymous browser with HTTP 403 and the agent must not fall back to this path.
- Only acceptable for genuinely public URLs from non-auth-gated source families.
- If this also fails for a non-Figma URL: log `BROWSER_CAPTURE_UNAVAILABLE` and continue with metadata only.

### Figma attach-failure notification

When Stage 1 fails for a Figma URL, the agent must write the following block into `context/figma_metadata_<FEATURE_ID>.md` and stop:

```
## Screenshot Frames

*No screenshots captured — BROWSER_CAPTURE_UNAVAILABLE.*

Reason: <one-line cause from the attach error>.

To enable capture in a future run:
1. Quit Chrome, then relaunch with remote debugging enabled:
   /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222 --no-first-run
2. Sign in to Figma in that Chrome window and open the target URL once.
3. Re-run the orchestrator; the figma evidence agent will attach via CDP and capture frames.
```

The notification surfaces the failure to the user with concrete remediation steps. It is the only acceptable outcome of a Figma attach failure — no anonymous browser launch.

### Capture sequence (after attaching or opening)

```bash
playwright-cli goto <figma_url>      # navigate to target frame/page
playwright-cli snapshot              # capture accessibility snapshot (element refs)
playwright-cli screenshot            # full-page screenshot; embed description in artifact
```

Repeat `goto` + `snapshot` + `screenshot` for each major Figma frame/flow you can enumerate.
Embed textual descriptions of each screenshot directly in `figma_metadata_<FEATURE_ID>.md`.

> `playwright-cli` resolves via nvm PATH. If not found, try:
> `$(nvm which current | xargs dirname)/playwright-cli` (or `nvm exec node -- playwright-cli`).

---

## Decision Matrix

| Tool | Budget | On success | On failure (Figma URL) | On failure (non-Figma) |
|------|--------|-----------|------------------------|------------------------|
| `curl http://localhost:9222/json/version` | 2 s | proceed to attach | write `BROWSER_CAPTURE_UNAVAILABLE` notification and stop | log `CDP_NOT_AVAILABLE`, skip to Stage 2 |
| `playwright-cli attach --cdp http://localhost:9222` | 10 s | goto + snapshot + screenshot | write `BROWSER_CAPTURE_UNAVAILABLE` notification and stop | log `CDP_ATTACH_FAILED`, try Stage 2 |
| `playwright-cli open <url>` | 30 s | snapshot + screenshot (public URLs only) | **forbidden for Figma** | log `BROWSER_CAPTURE_UNAVAILABLE` |

---

## Why this matters

- `playwright-cli attach chrome` (no `--cdp`) looks for a named Playwright browser session — it does **not** connect to a Chrome CDP endpoint and always fails with `connect ENOENT chrome`.
- `playwright-cli open <url>` starts a fresh unauthenticated browser — Figma blocks it with HTTP 403 at the CDN layer, so it is forbidden as a fallback for Figma URLs. Attempting it just wastes the time budget and produces no evidence.
- Only `playwright-cli attach --cdp http://localhost:9222` reuses your existing authenticated Chrome session, making it the only viable path for auth-gated design tools.
- Without the pre-check (`curl`), a missing CDP endpoint causes a 10-second wait before failing — doing the curl first fails in <1 s.
- When attach fails for a Figma URL, the agent surfaces the failure to the user via the `BROWSER_CAPTURE_UNAVAILABLE` notification rather than retrying with an anonymous browser. This gives the user concrete remediation steps (relaunch Chrome with `--remote-debugging-port=9222`, log in, retry) instead of silently producing an empty artifact.

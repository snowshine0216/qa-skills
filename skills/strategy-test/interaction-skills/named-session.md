**Purpose:** Use a single `playwright-cli` named session for a whole qa-browser-test run — first unit launches the browser, every later unit reuses it.
**Related:** [../SKILL.md](../SKILL.md), [./login.md](./login.md), [./session-handling.md](./session-handling.md)

> **Non-negotiables:** No REST/`fetch()` without explicit user confirmation. Never `click <x> <y>` (raw-coordinate click crashes the CLI). Pace browser actions 2–4s apart.

## Bootstrap (every unit)

The orchestrator injects `QA_BROWSER_PW_SESSION=qa-<run-id>` into your env. Run this once at the start of your unit:

```bash
if ! playwright-cli list 2>/dev/null | grep -qw "$QA_BROWSER_PW_SESSION"; then
  playwright-cli -s="$QA_BROWSER_PW_SESSION" open
fi
export PLAYWRIGHT_CLI_SESSION="$QA_BROWSER_PW_SESSION"
```

After step 2 every bare `playwright-cli <cmd>` targets the shared browser. No CDP attach, no Chrome remote-debugging port.

## When the session is missing

- **First unit of the run:** `playwright-cli list` returns no match → `open` is executed. The unit then runs the login flow per [login.md](./login.md).
- **Browser crashed mid-run:** `open` runs again. The unit must re-log-in before continuing (`grep`-detect login form, then call the credential flow).

## When the session is logged out

The browser is alive but the session token expired (30-min idle — see [session-handling.md](./session-handling.md)). Re-run the login flow; do NOT close or re-open the session.

## Cleanup

The orchestrator calls `playwright-cli -s="$QA_BROWSER_PW_SESSION" close` after Stage 9. If a run is interrupted, the next run reuses the leftover session (idempotent). Manual recovery: `playwright-cli close-all` or `playwright-cli kill-all` for zombies.

## Do not

- Do not call `playwright-cli attach --cdp=…`. CDP-attach is retired for qa-browser-test runs.
- Do not override `PLAYWRIGHT_CLI_SESSION` mid-unit.
- Do not call `playwright-cli close` (without `-s=…`) — that closes the default session, not the shared one.

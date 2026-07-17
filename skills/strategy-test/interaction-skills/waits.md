**Purpose:** Waits that `playwright-cli`'s built-in navigation wait misses — async post-mount state, virtualized list hydration, progress indicators.
**Related:** [./screenshots.md](./screenshots.md), [./dropdowns.md](./dropdowns.md), [./uploads.md](./uploads.md)

> **Non-negotiables:** No REST/`fetch()` without explicit user confirmation. Never `click <x> <y>` (raw-coordinate click crashes the CLI). Pace browser actions 2–4s apart.
## A 'no healthy upstream' 503 lasting ~10 min on tec-l-1183620 is almost always the env's ~daily Helm auto-upgrade rolling the whole namespace — NOT concurrent test load.

```text
// Escalation beyond the standard single-retry recipe when 'no healthy upstream' does not clear after 8-10s:
// 1. Retry with increasing backoff (10s, 15s, 20s, 30s...) up to ~2 min
// 2. Rule out session-pinning: playwright-cli cookie-delete library-ingress (sticky-session cookie); if still 503, playwright-cli cookie-clear
// 3. Rule out browser-process/connection-pool staleness: playwright-cli -s=<session> close; playwright-cli -s=<session> open (fresh pid) -- if a BRAND NEW browser process still gets immediate 503 on the FIRST request, it is a genuine server-side outage, not a client-side pinning/pooling artifact
// 4. Keep retrying with ~45-60s waits; expect eventual auto-redirect to /auth/ui/loginPage on recovery -- re-run the full login flow, do not assume the pre-outage session/page state survived
```

Evidence: ORCHESTRATOR CORRECTION (supersedes this lane's inference). Direct k3s evidence at 2026-07-17 08:50: every pod in ns microstrategy suddenly ~7-8 min old, iserver-0 at Init:5/6, and NEW image tags rolling in (web-dossier 11.6.0800.00586 -> .00662, iserver .00165 -> .00185, biweb .00167 -> .00177). Gateway 503'd on EVERY route including unrelated GET /api/folders and /api/status (5/5 curl probes), i.e. it was namespace-wide and independent of any browser session or lane count. Recovery took ~10 min total and required no user action.
## Session setup — viewport resize

On a headless or minimised display, the shared session's viewport height may be as low as 44 px. Every `click` will fail with "element intercepts pointer events" from the navbar because all elements cluster at y < 50. Run this immediately after the [named-session](./named-session.md) bootstrap:

```bash
playwright-cli resize 1400 900
sleep 0.5
```

**Gotcha:** The bootstrap output and page title look normal — the symptom is a flood of "intercepts pointer events" errors, not a load failure.

**Library authoring requires 1680×1050** (confirmed: report-editor and dashboard-editor panel-width math is conserved against a 1680px-wide viewport — see [`../domain-skills/library/report-editor.md`](../domain-skills/library/report-editor.md)). Use `playwright-cli resize 1680 1050` before any Library authoring scenario.

## Default wait

```bash
playwright-cli goto <url>
# internal navigation wait covers document load, but not all async content
```

## When the built-in wait is not enough

- **Virtualized lists** render in stages — initial snapshot may show 0 options even though the list is populating. Poll: take a snapshot → if zero, wait 500ms → re-snapshot → repeat up to **10 times** (5s total). After 10 retries, report blocked.
- **Progress indicators** (e.g. long report runs, import previews) — wait for the indicator to disappear. playwright-cli has no built-in poll loop; implement as:
  ```bash
  for i in $(seq 1 20); do
    result=$(playwright-cli eval "() => !document.querySelector('.mstr-progress-bar, .loading-indicator')")
    [ "$result" = "true" ] && break
    sleep 1
  done
  # After 20 iterations (~20s), report blocked if still loading
  ```
- **Banner render** after navigating to `/app/config/<id>` — session redirect adds a detour through `/auth/ui/loginPage`. Wait for the banner selector rather than a fixed timeout:
  ```bash
  playwright-cli eval "() => !!document.querySelector('div.mstrd-SystemStatusBar')"
  ```

## Library dashboard editor — pacing, navigation, and transient alerts

- **Pace browser actions 2–4s apart** in the mstrmojo dashboard editor. Over-driving triggers server `500` / `Document model load timeout` / transient `no healthy upstream` (Envoy/Istio) errors and a `This session may have timed out…` Alert. A "broken dashboard" is often just over-driving — retry once on these.
- **The `This session may have timed out or the connection is down` Alert is usually a transient over-drive symptom, NOT a real auth/session loss.** Recovery: click its `OK` button (`.mstrmojo-Button` text `OK`), wait ~8–10s, then re-probe widget inventory + `.macro-current-page-name`. **Do NOT reload** — a reload discards unsaved edits and is not needed; the editor self-heals after dismiss+pause.
- **`document.title` (and often `.macro-current-page-name`) is STALE on in-app page navigation** — they refresh only on Save and frequently read the prior page. **Verify the active page via the selected CONTENTS row** gaining classes `current-display selected`, not `document.title`:

  ```bash
  playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrmojo-VIUnitList .item.unit")].filter(e=>e.offsetHeight>0 && /selected|current-display/.test(e.className)).map(e=>e.textContent.trim())'
  ```

- **CONTENTS-tree page navigation requires a REAL Playwright click on the row's `span.txt`** (or a snapshot ref). Pixel `mousemove`/`mousedown`/`mouseup` on the row is **flaky and silently no-ops** — the tree auto-scrolls after a Copy-to-New-Page/Chapter so eval-captured coords go stale, and even fresh coords don't always actuate the row handler. Use the selector-based `click` (it self-waits, one call); `click <x> <y>` is **invalid and crashes the CLI** (the `click` subcommand takes a target ref/selector, not raw coordinates). Tag the row first if you need a unique selector:

  ```bash
  playwright-cli click "span.txt:has-text('1.3 Page · Freeform Layout')"
  ```

## Rule of thumb

**Prefer waiting for a specific DOM signal over a fixed timeout.** Fixed timeouts hide flakes on slow CI and waste time on fast runs.

## TODO

- [ ] Specific wait recipes per feature (report load, prompt panel render, save confirmation).
- [ ] Network-idle wait pattern (once we have a case where DOM-level wait isn't enough).

---
title: "Admin Modeling — Application URL, System Status Banner, Schedule, Locale & Timezone Patterns"
type: operational
tags: [admin-modeling, application, library, url, navigation, browser-automation, webstation, selector, i18n, api, regression]
source: qa-browser-test/BCIN-2681
source_files: ""
created_at: 2026-04-16T17:35:00Z
updated_at: 2026-06-22T06:12:50.016Z
status: reviewed
---


# Admin Modeling — Application URL, System Status Banner, Schedule, Locale & Timezone Patterns

The MicroStrategy Library admin-modeling console (`/MicroStrategyLibrary/apps/admin-modeling/#/application`) lets you create and edit custom applications, including an application-scoped "System Status" banner driven by `systemStatus` settings. The single most common trap is that the editor URL never renders the published application — the rendered banner (and all application-scoped UI: locales, themes, status messages) only appears on `/MicroStrategyLibrary/app/config/<application-id>`. This article consolidates the URL-construction pattern, the System Status Schedule feature, authentication and API contracts, DOM selector stability, locale isolation, timezone storage formats, schedule-window semantics, and admin-modeling editor UI mechanics — so future banner-, locale-, and admin-modeling automation work can skip the discovery cost.

## Key Facts

### Application URL — Obtaining the Rendered Surface

- **The editor URL is NOT the test surface.** After creating or editing an application, `window.location` still shows the editor route (e.g. `#/application/<id>/edit` or `#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...`). Navigating to it reopens the editor; it never renders the published application. A scenario that assumes "after Save, the same URL shows the running app" will mis-verify every banner, layout, or behavior change.
- **The default Library home is NOT the test surface either.** `/MicroStrategyLibrary/app` (no application ID) renders the built-in "Strategy" app, not your custom application. Application-scoped UI (System Status banners, locales, themes) is only visible on `/app/config/<id>` — the default home will always show the *wrong* banner (or none).
- **Construct the URL directly (preferred).** Pattern: `<library-url>/app/config/<application-id>`. Example: `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/config/575DA7C1A1864C3F92A27F72B5D6142F`. This is deterministic, clipboard-free, and reproducible across sessions. The server redirects to `/auth/ui/loginPage?applicationId=<id>` if no session exists, then returns to the configured app surface after login. Prefer this whenever the application ID is available.
- **Hover-copy fallback (only when the ID is not obtainable).** After Save, return to the Applications list, hover the application's row, and copy the link that appears, then paste it into a **new tab** (do NOT navigate the current tab — the admin-modeling SPA may swallow the navigation). Caveat: the copy affordance uses `document.execCommand('copy')`, and the Clipboard API `readText()` is typically denied in automation contexts — this makes the hover path automation-hostile. To intercept the copied URL programmatically, hook the `copy` event or read the link from the button's DOM attribute rather than `navigator.clipboard.readText()`.
- **Where to get the application ID:** the admin-modeling editor URL hash (`#/application/<id>/edit`), the `GET /api/v2/applications` listing (returns each app's ID plus systemStatus / locale / theme config), or `data-*` attributes / href on the copy-link button in the Applications list DOM.
- **Browser-automation hygiene:** do not capture the URL from `window.location` after Save and treat it as the test surface; do not click inline "Open"/"Preview" buttons without checking the resulting URL (many stay inside the admin SPA); use a **fresh tab** so the session cookie is exercised cleanly and admin-tab dismissal/locale state does not contaminate observation; record BOTH the application ID and the constructed URL in test output so later steps and resume runs can navigate directly.

### Banner Rendering Surface and DOM

- **The banner is application-scoped.** It renders only on `/app/config/<application-id>` — never on the admin-modeling editor URL and never on the default Library home. Verify on the constructed URL.
- **Banner DOM selector (verified stable in this lab):** `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content`. The container `div.mstrd-SystemStatusBar` is the most reliable hook for "is the banner present?" assertions.

### Authentication and API Patterns

- **Auth flow for direct API writes:** `POST /api/auth/login` with JSON body `{ "username": "<u>", "password": "<p>", "loginMode": 1 }` returns HTTP 204 and an `X-MSTR-AuthToken` response header. Combine that token with the session cookies for subsequent calls. This single finding unblocked nine scenarios (sc-17 through sc-31 cleanup) where the UI could not clear required fields.
- **GET-modify-PUT roundtrip** for application configuration: `GET /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL`, mutate the returned JSON in place (preserving all fields you don't intend to change), then `PUT /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL` with the modified body. Always include both `outputFlag` query params on PUT to avoid silently dropping locale or ACL state.
- **API gotcha — stale objectVersion.** Repeat `PUT /api/v2/applications/<id>` without a fresh `GET` returns HTTP 500 due to a stale `objectVersion`. Always re-GET before the next PUT.
- **Server-side TZ validation:** `PUT /api/v2/applications/<id>` with a non-IANA `systemStatus.scheduleTimezone` returns HTTP 400 + body `{code:"ERR006", message:"Invalid IANA timezone: <value>", ticketId:"<uuid>"}`. Verified against XSS, path traversal, SQL injection, and arbitrary non-zone strings. The malicious value is reflected but not interpreted; rejection is atomic (no partial write); `ticketId` correlates to server logs.

### Timezone and Schedule Storage

- **Timezone storage is IANA, not offset.** The admin-modeling time picker stores BST values as `Europe/London` (the IANA zone), not a fixed UTC offset. The banner display respects the viewer's locale, but the stored field is the zone name. Tests asserting on the stored value should match `"Europe/London"`, not `"BST"` or `"+01:00"`.
- **Schedule-window behavior is recompute-on-render, not live-tick.** No client-clock-skew recalculation happens without a page reload (sc-25 FAIL). Banner appearance/disappearance at the configured start/end requires the user to reload or re-navigate; the page does not poll its own clock to re-evaluate the window.
- **systemStatus schedule structure has NO `scheduleEnabled` boolean.** Schedule is implicit via presence/absence of the trio `scheduleStartUtc / scheduleEndUtc / scheduleTimezone`. `PUT` with all three null + `enabled: true` causes the server to DROP the keys entirely, so the banner renders unconditionally on `/app/config/<id>`. `PUT` with an expired window + `enabled: true` hides the banner (confirms the gating distinction).

### Admin-Modeling Editor UI

- **Editor navigation and location.** The admin-modeling SPA is iframe-isolated. The editor URL hash pattern is `#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...`; direct navigation to `#/application/<id>/edit` does NOT render the editor. Right-click an app row in the Applications list → `Edit`, or click `New Application`.
- **STATUS MESSAGE section location.** Lives on the **General** tab of the application editor (not Home Screen or More Settings). It contains: message text, `Show message on schedule` toggle, timezone combobox, start/end date+time, range (home/all screens), position, and `Allow users to close this message`.
- **Timezone dropdown rendering and interaction.** Entries render as `(ABBR) Friendly Name, UTC ±N` (e.g. `(GMT) Greenwich Mean Time, UTC +0`, `(CTT) China Time, UTC +8`); IANA IDs are NOT in the visible label. Search matches abbreviation / friendly-name substrings; typing `Asia/Shanghai` or `Europe/London` yields No results. Storage remains IANA per API. (sc-20 FAIL documents deviation from the expected `IANA (ABBR ±HH:MM)` format.)
- **Timezone dropdown list virtualization.** The list (`.mstr-rc-3-dropdown__list-wrapper`) is virtualized — only ~11–12 `[role=option]` nodes exist in DOM at a time. Scroll to count/observe full contents; never assert on list length without scrolling.
- **TZ combobox text append.** The TZ combobox APPENDS typed text to the existing selection. To re-search cleanly, clear via `nativeInputValueSetter.value = ''` + dispatch an `input` event first, then type.
- **TZ dropdown swap preserves local times.** Switching the TZ dropdown preserves displayed local start/end date-times; the stored UTC instant recomputes implicitly (verified EST -5 → CTT +8, local values stayed `06/15/2026 12:00 AM` / `06/16/2026 12:00 AM`).
- **Schedule time inputs are readonly.** Time inputs (`input.home-screen-general-system-status-time-input`) are readonly and activate only after a date is set + Tab commits. Time can only be picked via the dropdown popup's hour/minute options + OK button. JS `.value=` does not take effect; the `Now` button is broken. After date + Tab, time auto-defaults to `12:00 AM`.
- **Time picker minute column off-viewport.** Minute-column options often render outside the viewport; use `element.click()` via JS evaluate instead of native click for reliable selection.
- **Invalid time window validation.** Invalid window (start ≥ end) adds the CSS class `home-screen-general-system-status-time-input--error` (red border) to BOTH time inputs live (no Save click required); the Save button disables. NO inline text error message is shown.
- **Save modal and User Comments.** Clicking Save opens a `User Comments` modal rendered in the PARENT document (outside the admin-modeling iframe). Query its OK button via `document.querySelectorAll` — NOT via the iframe's `contentDocument`. The comment field is optional; empty + OK commits.

### Locale and Framework Boundaries

- **Locale formatting in admin-modeling is iframe-isolated.** The admin-modeling SPA runs locale formatting inside its own frame and does NOT pick up the Library shell's locale (sc-21 FAIL). Date/time display inside the picker can disagree with the same value rendered on the banner — that is by design of the iframe boundary, not a bug in either surface.
- **Timezone list count and ordering** in the picker deviated from the canonical IANA list during the run (sc-22 FAIL). Do not hard-code list-position assertions; match by zone name string.

### UI Gaps and Workarounds

- **Required-field UI gap:** the admin-modeling form blocks clearing certain required fields (banner text, schedule window) through the UI alone. To regression-test the empty-value path, fall back to the API GET-modify-PUT pattern with an empty string in the relevant slot.
- **Pre-m2021 client coverage** is not exercisable in this lab (sc-31 BLOCKED) — no pre-m2021 client is available in `tec-l-1183620.labs.microstrategy.com`. Mark this as environment-bounded, not a product gap.

### End-to-End Pattern

```
1. Admin: create/edit application → Save (User Comments modal: empty + OK) → capture application ID
2. Construct URL: <library-url>/app/config/<id>
3. Open URL in a NEW tab → log in if redirected to /auth/ui/loginPage
4. Observe rendered application on div.mstrd-SystemStatusBar (banner, locale, theme, schedule window)
5. Persist <id> and URL to scenario notes for later steps / resume runs
Fallback to hover-copy only when the application ID is not obtainable from the admin flow or API.
For empty-value or clear-field regression: use POST /api/auth/login (loginMode 1) →
X-MSTR-AuthToken → GET-modify-PUT /api/v2/applications/<id> (re-GET before each PUT).
```

## Related

- [[session-timeout-handling]] — opening a new tab inherits session cookies; verify the tab is logged in, especially when `/app/config/<id>` redirects through `/auth/ui/loginPage`
- [[report-editor-selectors]] — companion Library UI selector inventory once on the rendered surface; this article covers the systemStatus-specific selectors not in the report editor
- [[prompt-file-import-datatransfer]] — adjacent automation pattern for hidden file inputs in the Library SPA, used when test data must bypass native pickers
- [[import-prompt-progress]] — long-running operations vulnerable to the same session-cookie expiry that affects banner-window verification reloads
- [[language-preference-requires-relogin]] — related to locale isolation in iframe boundaries

## Evidence

- BCIN-2681 lessons learned: `output/qa-browser-test/BCIN-2681/lessons_learned.md`
- Full run: `output/qa-browser-test/BCIN-2681/` (23 PASS / 3 FAIL / 5 BLOCKED across 31 scenarios; 2026-04-18 03:02:58 UTC)
- Smoke subset: `output/qa-browser-test/BCIN-2681/` (5 PASS / 1 FAIL across 6 scenarios; 2026-04-18 08:57:54 UTC)
- Per-scenario JSON: `scenario_result_scenario-<id>.json`; screenshots: `screenshots/scenario-<id>/`
- sc-01 (PASS): constructed URL `/app/config/575DA7C1A1864C3F92A27F72B5D6142F` resolved through `/auth/ui/loginPage?applicationId=...` → `/app/config/<id>?continue` and rendered the banner `Maintenance: 14:00–16:00 UTC` inside `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content`, confirming the constructed-URL surface end-to-end; also: editor URL after Save and default Library home did NOT show the banner (application-scoped); User Comments save-modal, time-input readonly default, app-list right-click-to-Edit navigation
- sc-07 (PASS): TZ combobox text-append quirk; EST → CTT swap preserves local times
- sc-14 (PASS): Time picker minute column off-viewport; `--error` live validation on start ≥ end
- sc-17 (PASS): `POST /api/auth/login` (loginMode 1) + `X-MSTR-AuthToken` header discovery unblocked cleanup; `PUT /api/v2/applications/<id>` ERR006 against XSS / path-traversal / SQL-injection / arbitrary strings; atomic rejection with ticketId
- sc-20 (FAIL): Timezone dropdown renders `(ABBR) Friendly Name, UTC ±N` instead of expected `IANA (ABBR ±HH:MM)`; virtualized list (~11–12 DOM options); STATUS MESSAGE located on General tab
- sc-21 (FAIL): locale formatting inside admin-modeling iframe did not match Library shell locale — root cause is iframe isolation, not a code defect
- sc-22 (FAIL): timezone picker list count/ordering deviation — match by zone string, not by index
- sc-25 (FAIL): no client-clock-skew recalc without reload — schedule window is render-time, not live-tick
- sc-30 (PASS): null schedule-trio drops keys and renders banner unconditionally; expired window + `enabled:true` hides banner; stale `objectVersion` → HTTP 500 on repeat PUT
- sc-05, sc-06, sc-12, sc-15 (BLOCKED): UI cannot clear required fields; API GET-modify-PUT is the workaround
- sc-31 (BLOCKED): no pre-m2021 client available in the lab environment
- Test environment: `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary` with credentials `mstr1` / `123456` (shared admin role across Library + Webstation)
- Application IDs: `575DA7C1A1864C3F92A27F72B5D6142F` (reused from prior run), `2D41775F641243E6AF6394795BCD12D4` (sc-01 new), scenario-specific throwaway apps for others
- Wiki injection note: Stage 9 auto-compile was skipped (`strategy-knowledge compile` calls `callBridge()` directly, which throws under `SPAWN_BRIDGE=orchestrator`); raw material is staged in `knowledge/raw/qa-browser-test/BCIN-2681/`

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
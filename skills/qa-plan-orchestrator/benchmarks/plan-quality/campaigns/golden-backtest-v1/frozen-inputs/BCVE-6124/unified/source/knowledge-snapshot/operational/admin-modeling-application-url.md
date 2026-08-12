---
title: "Library Admin Console (Workstation, formerly Admin Modeling) — Application URL, Object-Browser Column Defaults, System Status Banner, Schedule, Locale & Timezone Patterns"
type: operational
tags: [admin-modeling, workstation, application, application-settings, object-browser, column-visibility, library, url, navigation, browser-automation, webstation, selector, i18n, api, regression]
source: qa-browser-test/BCIN-2681, qa-browser-test/BCIN-8171
source_files: ""
created_at: 2026-04-16T17:35:00Z
updated_at: 2026-07-21T09:45:00Z
status: reviewed
---


# Library Admin Console (Workstation) — Application URL, Object-Browser Column Defaults, System Status Banner, Schedule, Locale & Timezone Patterns

> ## ⚠️ READ FIRST — the console URL changed (verified 2026-07-21, build 11.6.0800.00318J)
>
> **The app slug was renamed `admin-modeling` → `workstation`, and the trailing slash is required.**
>
> | Path | Result |
> |---|---|
> | `/MicroStrategyLibrary/apps/admin-modeling/…` | **404** (server-side Tomcat) |
> | `/MicroStrategyLibrary/apps/workstation` (no trailing slash) | **404** |
> | `/MicroStrategyLibrary/apps/workstation/` | **200 — use this** |
>
> This matters far beyond a broken link: a stale-slug 404 reads exactly like *"the admin UI was
> never implemented"*. That misreading is what originally caused a whole cluster of BCIN-8171
> units to be reported blocked. **Before concluding an admin surface does not exist, confirm you
> are on the current slug.**
>
> Everything below that was written against `admin-modeling` still applies to the same SPA — only
> the slug changed. Occurrences have been updated in place; where the historical evidence was
> gathered under the old name it is labelled as such.

The MicroStrategy Library admin console (`/MicroStrategyLibrary/apps/workstation/#/application`) lets you create and edit custom applications, including an application-scoped "System Status" banner driven by `systemStatus` settings and the object-browser default column visibility driven by `reportSettings.objectInfoVisibility`. The single most common trap is that the editor URL never renders the published application — the rendered banner (and all application-scoped UI: locales, themes, status messages) only appears on `/MicroStrategyLibrary/app/config/<application-id>`. This article consolidates the URL-construction pattern, the object-browser column-default setting and its application-context trap, the System Status Schedule feature, authentication and API contracts, DOM selector stability, locale isolation, timezone storage formats, schedule-window semantics, and admin-console editor UI mechanics — so future banner-, locale-, column-default- and admin-console automation work can skip the discovery cost.

## Key Facts

### Application URL — Obtaining the Rendered Surface

- **The editor URL is NOT the test surface.** After creating or editing an application, `window.location` still shows the editor route (e.g. `#/application/<id>/edit` or `#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...`). Navigating to it reopens the editor; it never renders the published application. A scenario that assumes "after Save, the same URL shows the running app" will mis-verify every banner, layout, or behavior change.
- **The default Library home is NOT the test surface either.** `/MicroStrategyLibrary/app` (no application ID) renders the built-in "Strategy" app, not your custom application. Application-scoped UI (System Status banners, locales, themes) is only visible on `/app/config/<id>` — the default home will always show the *wrong* banner (or none).
- **Construct the URL directly (preferred).** Pattern: `<library-url>/app/config/<application-id>`. Example: `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/config/575DA7C1A1864C3F92A27F72B5D6142F`. This is deterministic, clipboard-free, and reproducible across sessions. The server redirects to `/auth/ui/loginPage?applicationId=<id>` if no session exists, then returns to the configured app surface after login. Prefer this whenever the application ID is available.
- **Hover-copy fallback (only when the ID is not obtainable).** After Save, return to the Applications list, hover the application's row, and copy the link that appears, then paste it into a **new tab** (do NOT navigate the current tab — the Workstation console SPA may swallow the navigation). Caveat: the copy affordance uses `document.execCommand('copy')`, and the Clipboard API `readText()` is typically denied in automation contexts — this makes the hover path automation-hostile. To intercept the copied URL programmatically, hook the `copy` event or read the link from the button's DOM attribute rather than `navigator.clipboard.readText()`.
- **Where to get the application ID:** the Workstation console editor URL hash (`#/application/<id>/edit`), the `GET /api/v2/applications` listing (returns each app's ID plus systemStatus / locale / theme config), or `data-*` attributes / href on the copy-link button in the Applications list DOM.
- **Browser-automation hygiene:** do not capture the URL from `window.location` after Save and treat it as the test surface; do not click inline "Open"/"Preview" buttons without checking the resulting URL (many stay inside the admin SPA); use a **fresh tab** so the session cookie is exercised cleanly and admin-tab dismissal/locale state does not contaminate observation; record BOTH the application ID and the constructed URL in test output so later steps and resume runs can navigate directly.

### Object-Browser Default Columns — `reportSettings.objectInfoVisibility`

*(BCIN-8171, verified 2026-07-21 on build 11.6.0800.00318J. This setting did NOT exist on
11.6.0800.00274J — a run against an older build will correctly find no admin UI for it.)*

- **The setting.** `GET /api/v2/applications` returns, per application:

  ```json
  "reportSettings": { "objectInfoVisibility": {
    "type": bool, "owner": bool, "acg": bool,
    "dateCreated": bool, "dateModified": bool, "description": bool } }
  ```

  Exactly **six** keys. There is deliberately **no `name`** key — Name is locked visible in the
  object browser and therefore has no default-visibility toggle.
- **Writing a `name` key is silently stripped, not rejected.** `PUT` with
  `objectInfoVisibility.name` returns **204**, but the key is absent on read-back. Behaviourally
  correct, but do not read 204 as "stored exactly as sent" — always re-GET to confirm.
- **Admin UI path:** `/MicroStrategyLibrary/apps/workstation/` → left-nav **Applications** →
  right-click an app row → **Edit** → **Report Settings** tab → **INFORMATION DISPLAY** section
  ("Control the information that will be displayed in Report object browser…"). Toggles render as
  eye icons — reported as `icon-eye_open` / `icon-eye_close`, though only the visual toggles are
  screenshot-confirmed, so re-derive the class names from the DOM rather than hard-coding them.
- **Write is privilege-gated; read is NOT.** A non-administrator gets **200** on
  `GET /api/v2/applications` with full config bodies, but `PUT` returns **403 `ERR014`** naming the
  required privilege *Library-Anwendung verwalten* (Manage Library Application), with no mutation.
  The ungated read may be intentional (app pickers) but is worth a deliberate look.
- **Persistence is exact.** POST-create and PUT-update roundtrips both return the section
  byte-identical on re-GET.

#### ⚠️ The application-context trap (cost a full false "product defect" verdict)

**The report editor runs under the DEFAULT "Strategy" application — not whatever app surface you
navigated in from.** Setting `objectInfoVisibility` on a *custom* app and then browsing into a
report from that app's `/app/config/<id>` surface does **not** put the editor in that app's
context. The setting is simply never read, and the resulting "zero network requests referencing my
application id" looks exactly like *"the product ignores the setting"*. It is not.

Read the editor's actual application id off its own bootstrap call:

```
POST /api/model/reports/<objectId>/instances?…&applicationId=C2B2023642F6753A2EF159A75E0CFF29
```

A corroborating signal for the same id is `GET /api/v2/library?…&applicationId=<id>` on the view
page before Edit is clicked. Application-scoped `localStorage` keys on the Library origin are also
keyed by application id and can be used as a cross-check.

> **Provenance:** the two request shapes above were read from a live network capture during the
> BCIN-8171 re-test but were not saved as HAR/log artifacts, so treat them as observed-once rather
> than replay-verified — confirm the exact query-string shape on your own build before depending
> on it. What *is* artifact-backed is the conclusion they support, which was established
> independently by the six-column experiment below.

**To test whether the object browser honors the setting:** set it on the application the editor is
actually scoped to, clear BOTH localStorage keys (see below), and reload. Done that way, all six
columns are honored exactly — confirmed via the Columns tool panel *and* the rendered
`.ag-header-cell[col-id]` set.

**Generalise this:** when a lane concludes "feature X is ignored", first prove feature X was in
scope for the surface under test. An absence-of-evidence signal (no network call, no DOM node) is
usually cheaper to explain by wrong-context than by product breakage.

#### Related object-browser facts

- **The localStorage key is PREFIXED:** `mstr.report.objectBrowserGridColumnOptions`. The bare
  `objectBrowserGridColumnOptions` is a **no-op** — clearing only the bare key leaves the
  preference intact and silently invalidates any "default visibility" assertion. Clear both and
  read each back as `null` before asserting a default.
- **The Columns tool panel is authoritative**, not the grid header row — the header is
  horizontally virtualized and under-reports.
- **Out-of-box default diverges from the documented contract.** The default "Strategy" app ships
  with **no `reportSettings` key at all** (see the note below — it is *absent*, not `null`), so the
  object browser falls back to a hardcoded set with Owner **hidden** / Description **visible**,
  while the design contract states Owner visible / Description hidden. The mechanism itself is
  fine. Open product question: should the default app ship with `objectInfoVisibility` populated,
  or should the hardcoded fallback match the contract?
- **`reportSettings` is ABSENT, not `null` — do not assert `=== null`.** On an application with no
  object-browser default configured, `GET /api/v2/applications/<id>` omits the `reportSettings`
  key entirely. This is easy to get wrong: `dict.get('reportSettings')` in Python returns `None`
  and `json.dumps(None)` prints `null`, so a naive probe reports "null" for a key that is not
  there. Test with a presence check (`'reportSettings' in obj`), not an equality check against
  `null`. Verified directly on the default "Strategy" app, 2026-07-21.

### Banner Rendering Surface and DOM

- **The banner is application-scoped.** It renders only on `/app/config/<application-id>` — never on the Workstation console editor URL and never on the default Library home. Verify on the constructed URL.
- **Banner DOM selector (verified stable in this lab):** `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content`. The container `div.mstrd-SystemStatusBar` is the most reliable hook for "is the banner present?" assertions.

### Authentication and API Patterns

- **Auth flow for direct API writes:** `POST /api/auth/login` with JSON body `{ "username": "<u>", "password": "<p>", "loginMode": 1 }` returns HTTP 204 and an `X-MSTR-AuthToken` response header. Combine that token with the session cookies for subsequent calls. This single finding unblocked nine scenarios (sc-17 through sc-31 cleanup) where the UI could not clear required fields.
- **GET-modify-PUT roundtrip** for application configuration: `GET /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL`, mutate the returned JSON in place (preserving all fields you don't intend to change), then `PUT /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL` with the modified body. Always include both `outputFlag` query params on PUT to avoid silently dropping locale or ACL state.
- **API gotcha — stale objectVersion.** Repeat `PUT /api/v2/applications/<id>` without a fresh `GET` returns HTTP 500 due to a stale `objectVersion`. Always re-GET before the next PUT.
- **Server-side TZ validation:** `PUT /api/v2/applications/<id>` with a non-IANA `systemStatus.scheduleTimezone` returns HTTP 400 + body `{code:"ERR006", message:"Invalid IANA timezone: <value>", ticketId:"<uuid>"}`. Verified against XSS, path traversal, SQL injection, and arbitrary non-zone strings. The malicious value is reflected but not interpreted; rejection is atomic (no partial write); `ticketId` correlates to server logs.

### Timezone and Schedule Storage

- **Timezone storage is IANA, not offset.** The Workstation console time picker stores BST values as `Europe/London` (the IANA zone), not a fixed UTC offset. The banner display respects the viewer's locale, but the stored field is the zone name. Tests asserting on the stored value should match `"Europe/London"`, not `"BST"` or `"+01:00"`.
- **Schedule-window behavior is recompute-on-render, not live-tick.** No client-clock-skew recalculation happens without a page reload (sc-25 FAIL). Banner appearance/disappearance at the configured start/end requires the user to reload or re-navigate; the page does not poll its own clock to re-evaluate the window.
- **systemStatus schedule structure has NO `scheduleEnabled` boolean.** Schedule is implicit via presence/absence of the trio `scheduleStartUtc / scheduleEndUtc / scheduleTimezone`. `PUT` with all three null + `enabled: true` causes the server to DROP the keys entirely, so the banner renders unconditionally on `/app/config/<id>`. `PUT` with an expired window + `enabled: true` hides the banner (confirms the gating distinction).

### Workstation Console Editor UI (formerly Admin Modeling)

- **Editor navigation and location.** The Workstation console SPA is iframe-isolated. The editor URL hash pattern is `#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...`; direct navigation to `#/application/<id>/edit` does NOT render the editor. Right-click an app row in the Applications list → `Edit`, or click `New Application`.
- **STATUS MESSAGE section location.** Lives on the **General** tab of the application editor (not Home Screen or More Settings). It contains: message text, `Show message on schedule` toggle, timezone combobox, start/end date+time, range (home/all screens), position, and `Allow users to close this message`.
- **Timezone dropdown rendering and interaction.** Entries render as `(ABBR) Friendly Name, UTC ±N` (e.g. `(GMT) Greenwich Mean Time, UTC +0`, `(CTT) China Time, UTC +8`); IANA IDs are NOT in the visible label. Search matches abbreviation / friendly-name substrings; typing `Asia/Shanghai` or `Europe/London` yields No results. Storage remains IANA per API. (sc-20 FAIL documents deviation from the expected `IANA (ABBR ±HH:MM)` format.)
- **Timezone dropdown list virtualization.** The list (`.mstr-rc-3-dropdown__list-wrapper`) is virtualized — only ~11–12 `[role=option]` nodes exist in DOM at a time. Scroll to count/observe full contents; never assert on list length without scrolling.
- **TZ combobox text append.** The TZ combobox APPENDS typed text to the existing selection. To re-search cleanly, clear via `nativeInputValueSetter.value = ''` + dispatch an `input` event first, then type.
- **TZ dropdown swap preserves local times.** Switching the TZ dropdown preserves displayed local start/end date-times; the stored UTC instant recomputes implicitly (verified EST -5 → CTT +8, local values stayed `06/15/2026 12:00 AM` / `06/16/2026 12:00 AM`).
- **Schedule time inputs are readonly.** Time inputs (`input.home-screen-general-system-status-time-input`) are readonly and activate only after a date is set + Tab commits. Time can only be picked via the dropdown popup's hour/minute options + OK button. JS `.value=` does not take effect; the `Now` button is broken. After date + Tab, time auto-defaults to `12:00 AM`.
- **Time picker minute column off-viewport.** Minute-column options often render outside the viewport; use `element.click()` via JS evaluate instead of native click for reliable selection.
- **Invalid time window validation.** Invalid window (start ≥ end) adds the CSS class `home-screen-general-system-status-time-input--error` (red border) to BOTH time inputs live (no Save click required); the Save button disables. NO inline text error message is shown.
- **Save modal and User Comments.** Clicking Save opens a `User Comments` modal rendered in the PARENT document (outside the Workstation console iframe). Query its OK button via `document.querySelectorAll` — NOT via the iframe's `contentDocument`. The comment field is optional; empty + OK commits.

### Locale and Framework Boundaries

- **Locale formatting in the Workstation console is iframe-isolated.** The console SPA runs locale formatting inside its own frame and does NOT pick up the Library shell's locale (sc-21 FAIL). Date/time display inside the picker can disagree with the same value rendered on the banner — that is by design of the iframe boundary, not a bug in either surface.
- **Timezone list count and ordering** in the picker deviated from the canonical IANA list during the run (sc-22 FAIL). Do not hard-code list-position assertions; match by zone name string.

### UI Gaps and Workarounds

- **Required-field UI gap:** the Workstation console form blocks clearing certain required fields (banner text, schedule window) through the UI alone. To regression-test the empty-value path, fall back to the API GET-modify-PUT pattern with an empty string in the relevant slot.
- **Pre-m2021 client coverage** is not exercisable in this lab (sc-31 BLOCKED) — no pre-m2021 client is available in `tec-l-1183620.labs.microstrategy.com`. Mark this as environment-bounded, not a product gap.
- **`workstation-web` plugin 404 is NOISY but NON-BLOCKING.** On build .00318J,
  `/plugins/workstation-web/workstation.json` returns a hard 404 and the console logs a repeating
  `Error processing plugin: Error: Unknown variable dynamic import: ../../../../plugins/workstation-web/workstation.json`.
  Applications / Report Settings are served by a *different* plugin (reported as
  `workstation-administration-monitors` — that exact name is observed-once, not artifact-backed),
  which loads and works normally **for an administrator**. The load-bearing, verified part is that
  the admin console is fully usable for an admin despite this 404: the shell itself is healthy
  (its `index.js` and `manifest.json` both serve 200) and all six toggles were driven through it.
  **Do not conclude "the console is broken" from this error alone** — verify with an admin session
  first. A *non-administrator* does see a permanently blank content pane on the same route, but
  that is the role gate, not this plugin bug; the two are easy to conflate.
- **Parallel-lane hazard (self-inflicted, not a product bug):** running several QA lanes that each
  create an application with the SAME name produces
  `Cannot create object because the name is in use` on **Save of an existing app**. Give each lane
  a uniquely-named application. Do not file this as a defect without first ruling out concurrent
  lanes of your own.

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

Testing object-browser column defaults specifically:

```
1. Open the report editor normally and read applicationId off its bootstrap call:
   POST /api/model/reports/<objectId>/instances?...&applicationId=<APP>
   ^ this is the app the editor is ACTUALLY scoped to; do NOT assume it is your custom app
2. Set reportSettings.objectInfoVisibility on <APP> via GET-modify-PUT (re-GET before each PUT)
3. Clear BOTH localStorage keys on the Library origin and read each back as null:
     mstr.report.objectBrowserGridColumnOptions   <-- the real one
     objectBrowserGridColumnOptions               <-- bare key is a NO-OP
4. Reload the editor; read the column set from the ag-Grid COLUMNS TOOL PANEL
   (the header row is virtualized and under-reports)
5. If <APP> was the shared default "Strategy" app, RESTORE reportSettings to null and verify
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
- sc-21 (FAIL): locale formatting inside the console iframe did not match Library shell locale — root cause is iframe isolation, not a code defect
- sc-22 (FAIL): timezone picker list count/ordering deviation — match by zone string, not by index
- sc-25 (FAIL): no client-clock-skew recalc without reload — schedule window is render-time, not live-tick
- sc-30 (PASS): null schedule-trio drops keys and renders banner unconditionally; expired window + `enabled:true` hides banner; stale `objectVersion` → HTTP 500 on repeat PUT
- sc-05, sc-06, sc-12, sc-15 (BLOCKED): UI cannot clear required fields; API GET-modify-PUT is the workaround
- sc-31 (BLOCKED): no pre-m2021 client available in the lab environment
- Test environment: `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary` with credentials supplied out-of-band (shared admin role across Library + Webstation)
- Application IDs: `575DA7C1A1864C3F92A27F72B5D6142F` (reused from prior run), `2D41775F641243E6AF6394795BCD12D4` (sc-01 new), scenario-specific throwaway apps for others
- Wiki injection note: Stage 9 auto-compile was skipped (`strategy-knowledge compile` calls `callBridge()` directly, which throws under `SPAWN_BRIDGE=orchestrator`); raw material is staged in `knowledge/raw/qa-browser-test/BCIN-2681/`

### BCIN-8171 re-test — 2026-07-21, build 11.6.0800.00318J (slug rename + object-browser column defaults)

- Re-test report: `output/qa-browser-test/BCIN-8171/retest-20260721/RETEST_REPORT.md` (9 units
  previously blocked on the application-settings layer; 8 PASS, 1 open product question)
- **Slug rename verified over authenticated HTTP:** `/apps/admin-modeling/` → **404**;
  `/apps/workstation` (no trailing slash) → **404**; `/apps/workstation/` → **200**. Shell assets
  healthy (`index.js` 200 / 4,708,198 B; `manifest.json` 200);
  `/plugins/workstation-web/workstation.json` → **404** (noisy, non-blocking).
- **Admin UI confirmed:** Report Settings tab → INFORMATION DISPLAY. All six toggles exercised in
  the UI, saved, and each verified against the API store — six for six, plus a fresh-reopen
  confirming the persisted state (full UI → Save → store → reload roundtrip).
- **Name has no toggle (non-vacuous):** visible toggle labels are exactly Type, Owner, Access
  Granted, Creation Time, Modification Time, Description; Name renders as plain text with no icon
  sibling and no `cursor:pointer`.
- **Store roundtrip:** POST-create → GET and PUT-update → GET both byte-exact, run twice against
  independent throwaway apps; `objectInfoVisibility.name` accepted (204) but stripped on read-back.
- **Privilege gate:** as non-admin `USR_LimitedACG` — `GET /api/v2/applications` 200 (ungated),
  `PUT` **403 `ERR014`** requiring *Library-Anwendung verwalten*, re-GET confirmed unmutated.
- **Application-context trap (the expensive one):** a first pass concluded the object browser
  ignores the setting and flipped three units to FAIL. Overturned on adjudication — the editor
  bootstrap call carries
  `applicationId=C2B2023642F6753A2EF159A75E0CFF29` (the default "Strategy" app), never the custom
  app the setting had been written to. Setting the same distinctive value on the Strategy app made
  all six columns honor it exactly, confirmed via the Columns tool panel *and* the rendered
  `.ag-header-cell[col-id]` set. Strategy was then restored to its baseline and verified — the
  before/after JSON captures (`adjudication/evidence-01…`, `evidence-03…`) diff byte-identical
  apart from `dateModified` / `objectVersion`. Note the restored baseline has `reportSettings`
  **absent**, not set to `null`.
- **Open product question:** the default "Strategy" app ships with no `reportSettings` key, so the
  hardcoded fallback gives Owner hidden / Description visible against a contract of Owner visible /
  Description hidden. Needs a dev/PO decision, not more testing.
- Environment hygiene: all throwaway applications deleted; application count returned to its
  pre-test value; default app unmodified at end of run.

## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
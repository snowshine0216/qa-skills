---
title: Status Message Schedule Editor and Timezone API Behaviors (BCIN-2681 smoke subset)
type: operational
tags: [library, webstation, selector, i18n, api, regression]
source: qa-browser-test/BCIN-2681
source_files: []
created_at: 2026-04-18T08:57:54.436Z
updated_at: 2026-04-18T08:57:54.436Z
status: draft
---


Follow-up lessons from the BCIN-2681 smoke subset (6 of 31 scenarios, 5 PASS / 1 FAIL) covering the admin-modeling Status Message schedule editor: timezone dropdown rendering, schedule date/time picker mechanics, Save-modal flow, application-list navigation, and the server-side contract for `systemStatus.scheduleTimezone` / schedule-trio nulls on `PUT /api/v2/applications/<id>`.

## Key Facts

- Timezone dropdown entries render as `(ABBR) Friendly Name, UTC ±N` (e.g. `(GMT) Greenwich Mean Time, UTC +0`, `(CTT) China Time, UTC +8`); IANA IDs are NOT in the visible label. Search matches abbreviation / friendly-name substrings; typing `Asia/Shanghai` or `Europe/London` yields No results. Storage remains IANA per API. sc-20 FAIL documents deviation from the expected `IANA (ABBR ±HH:MM)` format.
- Timezone dropdown list (`.mstr-rc-3-dropdown__list-wrapper`) is virtualized — only ~11–12 `[role=option]` nodes exist in DOM at a time. Scroll to count/observe full contents; never assert on list length without scrolling.
- TZ combobox APPENDS text to the existing selection when typed into directly. To re-search cleanly, clear via `nativeInputValueSetter.value = ''` + dispatch an `input` event first, then type.
- Switching the TZ dropdown preserves displayed local start/end date-times; stored UTC instant recomputes implicitly (verified EST -5 → CTT +8, local values stayed `06/15/2026 12:00 AM` / `06/16/2026 12:00 AM`).
- Schedule time inputs (`input.home-screen-general-system-status-time-input`) are readonly. They activate only after a date is set + Tab commits. Time can only be picked via the dropdown popup's hour/minute options + OK button. JS `.value=` does not take effect. The `Now` button is broken. After date + Tab, time auto-defaults to `12:00 AM`.
- Minute-column options in the time picker often render outside the viewport; use `element.click()` via JS evaluate instead of native click for reliable selection.
- Invalid time window (start ≥ end) adds the CSS class `home-screen-general-system-status-time-input--error` (red border) to BOTH time inputs live (no Save click required); Save button disables. NO inline text error message is shown.
- Clicking Save in the application editor opens a `User Comments` modal rendered in the PARENT document (outside the admin-modeling iframe). Query its OK button via `document.querySelectorAll` — NOT via the iframe's `contentDocument`. The comment field is optional; empty + OK commits.
- Clicking an app name in the Applications list selects the row (double-click enters rename mode). To open the editor, right-click the row → `Edit` from the context menu, or click `New Application`. Editor URL hash pattern is `#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...`; direct navigation to `#/application/<id>/edit` does NOT render the editor.
- The STATUS MESSAGE section lives on the **General** tab of the application editor (not Home Screen or More Settings). It contains: message text, `Show message on schedule` toggle, timezone combobox, start/end date+time, range (home/all screens), position, and `Allow users to close this message`.
- Server-side TZ validation: `PUT /api/v2/applications/<id>` with a non-IANA `systemStatus.scheduleTimezone` returns HTTP 400 + body `{code:"ERR006", message:"Invalid IANA timezone: <value>", ticketId:"<uuid>"}`. Verified against XSS, path traversal, SQL injection, and arbitrary non-zone strings. Malicious value is reflected but not interpreted; rejection is atomic (no partial write); `ticketId` correlates to server logs.
- `systemStatus` has NO `scheduleEnabled` boolean. Schedule is implicit via presence/absence of the trio `scheduleStartUtc / scheduleEndUtc / scheduleTimezone`. PUT with all three null + `enabled: true` causes the server to DROP the keys entirely, so the banner renders unconditionally on `/app/config/<id>`. PUT with an expired window + `enabled: true` hides the banner (confirms gating distinction).
- API gotcha: repeat PUT on `/api/v2/applications/<id>` without a fresh GET returns HTTP 500 due to stale `objectVersion`. Always re-GET before the next PUT.

## Related

- [[system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681]]
- [[admin-modeling-application-url]]
- [[report-editor-selectors]]
- [[session-timeout-handling]]
- [[language-preference-requires-relogin]]

## Evidence

- Run directory: `output/qa-browser-test/BCIN-2681/` (smoke subset 2026-04-18; scenarios sc-01, sc-07, sc-14, sc-17, sc-20, sc-30).
- Per-scenario JSON: `scenario_result_scenario-<id>.json`; screenshots: `screenshots/scenario-<id>/`.
- sc-01: User Comments save-modal, time-input readonly default, app-list right-click-to-Edit navigation.
- sc-07: TZ combobox text-append quirk; EST → CTT swap preserves local times.
- sc-14: Time picker minute column off-viewport; `--error` live validation on start ≥ end.
- sc-17: `PUT /api/v2/applications/<id>` ERR006 against XSS / path-traversal / SQL-injection / arbitrary strings; atomic rejection with ticketId.
- sc-20 (FAIL): Timezone dropdown renders `(ABBR) Friendly Name, UTC ±N` instead of expected `IANA (ABBR ±HH:MM)`; virtualized list (~11–12 DOM options); STATUS MESSAGE located on General tab.
- sc-30: Null schedule-trio drops keys and renders banner unconditionally; expired window + `enabled:true` hides banner; stale `objectVersion` → HTTP 500 on repeat PUT.
- Application IDs: `575DA7C1A1864C3F92A27F72B5D6142F` (reused from prior run), `2D41775F641243E6AF6394795BCD12D4` (sc-01 new), scenario-specific throwaway apps for others.
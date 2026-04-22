**Purpose:** Admin-modeling editor UI for the System Status banner (Webstation surface) — STATUS MESSAGE section, TZ dropdown, schedule time inputs, required-field UI gaps. Sibling of `system-status-banner.md` (which covers rendering) and the `/api-patterns.md` fallback.
**Related:** [./application-url-pattern.md](./application-url-pattern.md), [../library/system-status-banner.md](../library/system-status-banner.md), [../library/api-patterns.md](../library/api-patterns.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

## Where the editor lives

**STATUS MESSAGE section** lives on the **General** tab of the application editor — NOT on Home Screen or More Settings. It contains: message text, `Show message on schedule` toggle, timezone combobox, start/end date+time, range (home/all screens), position, `Allow users to close this message`.

**Editor navigation.** The admin-modeling SPA is iframe-isolated. Editor URL hash pattern:

```
https://<host>/MicroStrategyLibrary/apps/admin-modeling#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...
```

**Gotcha:** direct navigation to `#/application/<id>/edit` does NOT render the editor. Right-click an app row in the Applications list → `Edit` from context menu, or click `New Application`.

## Timezone dropdown — virtualized + text-append

The TZ dropdown entries render as `(ABBR) Friendly Name, UTC ±N`. IANA IDs are NOT in the visible label — typing `Asia/Shanghai` or `Europe/London` yields No results. Storage remains IANA per API (see [../library/api-patterns.md](../library/api-patterns.md)). sc-20 documents the deviation from the expected `IANA (ABBR ±HH:MM)` format.

```javascript
// Selector for the dropdown list wrapper
document.querySelector('.mstr-rc-3-dropdown__list-wrapper');
// Visible option nodes at any moment (virtualized — ~11–12 only)
document.querySelectorAll('.mstr-rc-3-dropdown__list-wrapper [role="option"]');
```

**Gotcha — virtualized list.** Only ~11–12 `[role=option]` nodes exist in DOM at a time. Scroll the list wrapper to count / observe full contents; never assert on list length without scrolling. See [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md).

**Gotcha — combobox APPENDS text.** The TZ combobox appends to the existing selection when typed into directly. To re-search cleanly, clear via the native setter + dispatch an `input` event first:

```javascript
const input = document.querySelector('input[role="combobox"]'); // locate via aria role
const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
setter.call(input, '');
input.dispatchEvent(new Event('input', { bubbles: true }));
// now type the query
```

**Why:** React controlled inputs ignore direct `.value =` writes without a dispatched `input` event.

**TZ swap preserves local times.** Switching the TZ dropdown preserves displayed local start/end date-times; the stored UTC instant recomputes implicitly (verified EST -5 → CTT +8, local values stayed `06/15/2026 12:00 AM` / `06/16/2026 12:00 AM`).

## Schedule time inputs — readonly until committed

Time inputs carry the class `home-screen-general-system-status-time-input`. They are **readonly** and activate only after a date is set + `Tab` commits. Time can only be picked via the dropdown popup's hour/minute options + OK button. `JS .value=` does not take effect. The `Now` button is broken. After date + Tab, time auto-defaults to `12:00 AM`.

```javascript
// DOM query (for assertions — NOT for setting value)
document.querySelectorAll('input.home-screen-general-system-status-time-input');
```

**Gotcha — minute column off-viewport.** Minute-column options in the time picker often render outside the viewport. Use `element.click()` via JS eval instead of native click:

```bash
# Via playwright-cli (example — adapt the exact ref after snapshot)
playwright-cli eval "el => el.click()" e<minute-option-ref>
```

## Live validation — invalid time window

An invalid time window (start ≥ end) adds class `home-screen-general-system-status-time-input--error` (red border) to BOTH time inputs live (no Save click required); Save button disables. NO inline text error message is shown.

```javascript
// Check for the live-validation error state
document.querySelectorAll('.home-screen-general-system-status-time-input--error').length > 0;
```

## Save modal — User Comments (renders in PARENT document)

Clicking Save in the application editor opens a `User Comments` modal rendered in the **PARENT document** (outside the admin-modeling iframe). Query its OK button via `document.querySelectorAll` — NOT via the iframe's `contentDocument`. The comment field is optional; empty + OK commits.

```javascript
// From the parent frame (NOT from inside the iframe)
document.querySelectorAll('[role="dialog"] button'); // find OK by visible text
```

See [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md) for the parent-document-modal pattern in full.

## Required-field UI gap — API fallback

The admin-modeling form blocks clearing certain required fields (banner text, schedule window) through the UI alone. To regression-test the empty-value path, fall back to the API GET-modify-PUT pattern with an empty string in the relevant slot — see [../library/api-patterns.md](../library/api-patterns.md).

## Evidence

BCIN-2681 (sc-01, sc-07, sc-14, sc-20, sc-21, sc-22, sc-25).

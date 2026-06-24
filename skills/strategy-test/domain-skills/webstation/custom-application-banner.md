**Purpose:** Admin-modeling editor UI for the System Status banner (Webstation surface) — STATUS MESSAGE section, TZ dropdown, schedule time inputs, required-field UI gaps. Sibling of `system-status-banner.md` (which covers rendering) and the `/api-patterns.md` fallback.
**Related:** [./application-url-pattern.md](./application-url-pattern.md), [../library/system-status-banner.md](../library/system-status-banner.md), [../library/api-patterns.md](../library/api-patterns.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../interaction-skills/dropdowns.md](../../interaction-skills/dropdowns.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)
## Webstation app-default export Header/Footer use Quill .ql-editor + {-mention picker; insert macro via press '{' then type-filter then Enter (click does not insert)

```text
press '{'; press 'S';press 'Q';press 'L'; // .ql-mention-list-item 'Report SQL' becomes selected; press 'Enter' -> span.macro[data-value='{&ReportSQL}']
```

Evidence: On the (Default) Strategy app editor (id C2B2023642F6753A2EF159A75E0CFF29) Export Settings -> Report Export Settings -> More settings -> Customize header and footer, the Header/Footer default fields are Quill .ql-editor contenteditable DIVs (NOT the Library mstrd-TextAssistant-textbox). Macro insertion: real-click into the header .ql-editor (index 0), playwright-cli press '{' opens a .ql-mention-list-container picker of .ql-mention-list-item macros, then type-to-filter 'SQL' narrowed the list to exactly one selected item 'Report SQL', and press 'Enter' inserted the token. Result: header .ql-editor innerHTML <span class=macro data-value={&ReportSQL}>{&ReportSQL}</span>. A plain CLICK on the .ql-mention-list-item did NOT insert (Enter on the selected item is required).
## Clear a Webstation app-default Quill macro chip via container.__quill.deleteText(0,len,'user') (keyboard Delete fails on the atomic embed); editor Cancel+navigate raises a beforeunload dialog needing dialog-accept

```text
const q=document.querySelector('.ql-container').__quill; q.deleteText(0,q.getLength(),'user'); // then uncheck Customize header and footer + Save + OK
```

Evidence: Reverting the (Default) Strategy app export default: reopened the app editor via right-click row -> Edit, Export Settings tab. The saved state had Customize header and footer checked + Header {&ReportSQL}. To clear the macro chip (a Quill contenteditable=false embed that select-all+Delete via keyboard did NOT remove), used the Quill instance on the .ql-container (container.__quill) and called q.deleteText(0, q.getLength(), 'user') -> getText() became '\n'. Then unchecked Customize header and footer, Save -> OK the parent-doc User Comments modal. Verified persisted on reopen (Customize unchecked, ql-editors empty) and on the Library consumer side the Export-to-Excel dialog reverted to Customize header and footer aria-checked=false with no pre-populated Header/Footer (only the File Name textbox present). NOTE: navigating away from the editor after a Cancel raised a native beforeunload dialog requiring playwright-cli dialog-accept.
## Webstation app-default Customize header/footer is an ant-design checkbox id reportSettings.excelSettings.customizedContent.enabled; ql-editors pre-exist hidden; in-app Cancel with pending edits raises a parent-doc 'Are you sure you want to cancel' Yes/No dialog (separate from beforeunload)

```text
const input=doc.querySelector("#reportSettings\\.excelSettings\\.customizedContent\\.enabled"); input.checked; // state. Clear header chip: editors[0].closest('.ql-container').__quill.deleteText(0,q.getLength(),'user'). In-app Cancel pending-edits dialog: [role=dialog] with text 'Are you sure you want to cancel' -> button 'No' keeps edits.
```

Evidence: On the (Default) Strategy app editor (C2B2023642F6753A2EF159A75E0CFF29) Export Settings -> Report Export Settings -> More settings, the 'Customize header and footer' toggle is an ant-design checkbox with a STABLE input id 'reportSettings.excelSettings.customizedContent.enabled' (wrapper div.home-screen-export-settings-customize-header-footer). Reading input.checked is the reliable state check (no aria-checked node). The two .ql-editor DIVs exist in the DOM even while unchecked (offsetParent null = hidden); they become visible and editable only after the checkbox is checked. Toggling via coordinate click on the checkbox glyph at the label's left edge works. When the Cancel button was pressed earlier and a real edit was pending, a parent-document confirmation dialog 'Are you sure you want to cancel? All changes will be lost.' appeared (role=dialog, Yes/No buttons) -- click No to keep edits, Yes to discard. This is distinct from the native beforeunload dialog raised on navigate-away.
## Where the editor lives

**STATUS MESSAGE section** lives on the **General** tab of the application editor — NOT on Home Screen or More Settings. It contains: message text, `Show message on schedule` toggle, timezone combobox, start/end date+time, range (home/all screens), position, `Allow users to close this message`.

**Editor navigation.** The workstation SPA is iframe-isolated. Editor URL hash pattern:

```
https://<host>/MicroStrategyLibrary/apps/workstation#/application/<id>?windowId=homeScreenConfigEditor&editorCtx=...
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

Clicking Save in the application editor opens a `User Comments` modal rendered in the **PARENT document** (outside the workstation iframe). Query its OK button via `document.querySelectorAll` — NOT via the iframe's `contentDocument`. The comment field is optional; empty + OK commits.

```javascript
// From the parent frame (NOT from inside the iframe)
document.querySelectorAll('[role="dialog"] button'); // find OK by visible text
```

See [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md) for the parent-document-modal pattern in full.

## Required-field UI gap — API fallback

The workstation form blocks clearing certain required fields (banner text, schedule window) through the UI alone. To regression-test the empty-value path, fall back to the API GET-modify-PUT pattern with an empty string in the relevant slot — see [../library/api-patterns.md](../library/api-patterns.md).

## Evidence

BCIN-2681 (sc-01, sc-07, sc-14, sc-20, sc-21, sc-22, sc-25).

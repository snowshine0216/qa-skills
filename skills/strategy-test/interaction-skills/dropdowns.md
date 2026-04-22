**Purpose:** Virtualized dropdowns and text-append comboboxes — the MicroStrategy `.mstr-rc-3-dropdown__list-wrapper` only renders ~11–12 `[role=option]` nodes at a time; some comboboxes append text on type instead of replacing.
**Related:** [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md), [./waits.md](./waits.md)

## Virtualized list — ~11–12 options in DOM

The MicroStrategy dropdown list wrapper renders only a small window of options:

```javascript
// Total visible (virtualized) options at any moment
document.querySelectorAll('.mstr-rc-3-dropdown__list-wrapper [role="option"]').length;
// Typically 11–12 regardless of the underlying list size.
```

**Rule:** never assert on list length without scrolling through the full list. To count or find a specific entry, scroll the list wrapper and re-query:

```javascript
const wrapper = document.querySelector('.mstr-rc-3-dropdown__list-wrapper');
wrapper.scrollTop = wrapper.scrollHeight;
// then re-query — the window of rendered rows has shifted
```

## Text-append combobox

Some comboboxes (e.g. the timezone combobox in the System Status editor) **APPEND** typed text to the existing selection instead of replacing. Typing `Asia/Shanghai` on top of an existing `Europe/London` yields `Europe/LondonAsia/Shanghai`, which matches nothing.

**Fix — clear via the native setter before typing:**

```javascript
const input = document.querySelector('input[role="combobox"]'); // locate via aria role
const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
setter.call(input, '');
input.dispatchEvent(new Event('input', { bubbles: true }));
// now type the query
```

**Why:** React controlled inputs ignore direct `.value =` writes without a dispatched `input` event. The native setter bypasses React's synthetic-event wrapper.

## Search matches labels, not IDs

The TZ dropdown displays `(ABBR) Friendly Name, UTC ±N` (e.g. `(GMT) Greenwich Mean Time, UTC +0`). IANA IDs are NOT in the visible label — typing `Asia/Shanghai` or `Europe/London` yields No results. Storage remains IANA per the API (see [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md)).

## Ordering and count are NOT canonical

Timezone list count and ordering deviated from the canonical IANA list during BCIN-2681 (sc-22 FAIL). **Match by zone-name string, never by index.**

## TZ swap preserves local times

Switching the TZ dropdown preserves displayed local start/end date-times; the stored UTC instant recomputes implicitly (verified EST -5 → CTT +8, local values stayed `06/15/2026 12:00 AM` / `06/16/2026 12:00 AM`).

## TODO

- [ ] Non-MicroStrategy dropdown patterns (once we hit one).

## Evidence

BCIN-2681 sc-07, sc-20, sc-22.

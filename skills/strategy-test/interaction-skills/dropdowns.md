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

## ant-select-tree — options need real-mouse coordinates

ant-design's tree-select (the schema / folder picker that opens above ALL OBJECTS in the Library Report Editor) does NOT respond to `playwright-cli click <ref>` on the option rows — the listeners are bound at a layer the synthetic click does not reach.

**Fix — real-mouse the option:**

```bash
# Resolve the option's centre rect, then real-mouse it.
# Guard for null so a typo / unrendered dropdown fails diagnosably instead of crashing.
playwright-cli --raw eval '() => {
  const target = "MicroStrategy Tutorial";
  const options = Array.from(document.querySelectorAll(".ant-select-tree-node-content-wrapper"));
  const el = options.find(e => e.textContent.trim() === target);
  if (!el) {
    return { error: "option not found", target, available: options.map(o => o.textContent.trim()) };
  }
  el.scrollIntoView({ block: "center" });
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) };
}'
# If the result has `error`, snapshot the dropdown and confirm it has actually rendered
# (the panel mounts lazily). Otherwise:
# playwright-cli mousemove <x> <y> && playwright-cli mousedown && playwright-cli mouseup
```

The same rule applies to other ant-select-tree dropdowns on the editor surface. If the destination is the **Data Explorer** at MicroStrategy Tutorial root, the in-panel shortcut tile (`[data-feature-id='dataExplorer-shortcut']`) bypasses this requirement entirely — see [`../domain-skills/library/hierarchy-browse.md`](../domain-skills/library/hierarchy-browse.md).

## account-preferences combobox — dispatched mouse-event sequence

The Language / Time Zone combobox on the Library **Preferences** panel is a third variant (`.mstrd-DropDown.mstrd-Select`, `[data-feature-id="account-preferences-language-select"]`). Like ant-select-tree, a synthetic `click <ref>` on an option does NOT select it — the combobox keeps its current value. Here the working fix is a **dispatched mouse-event sequence** (not real-mouse coordinates):

```bash
# Open the dropdown — a normal click on the BUTTON works:
playwright-cli click '[data-feature-id="account-preferences-language-select"]'

# Each option's data-value is the underlying object's REST id. Options render lazily for a
# fresh user, so wait for the node to exist, then dispatch the sequence on it:
playwright-cli --raw eval '() => {
  const id = "<option data-value>";
  const o = document.querySelector(`[data-feature-id="account-preferences-language-option"][data-value="${id}"]`);
  if (!o) return { error: "option not rendered yet" };
  for (const t of ["pointerover","mouseover","pointerdown","mousedown","pointerup","mouseup","click"])
    o.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
  return { ok: true };
}'
```

**Verify by `aria-selected` / `data-value`, never the displayed label** — the label localizes once a non-English language is applied (e.g. `Chinese (Simplified)` → `中文(简体)`). Domain flow + re-login caveat: [../domain-skills/library/preferences.md](../domain-skills/library/preferences.md).

## TODO

- [ ] Non-MicroStrategy dropdown patterns (once we hit one).

## Evidence

BCIN-2681 sc-07, sc-20, sc-22. BCIN-7624 scenario-56 (ant-select-tree real-mouse requirement on the schema picker).

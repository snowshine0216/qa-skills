**Purpose:** Virtualized dropdowns and text-append comboboxes — the MicroStrategy `.mstr-rc-3-dropdown__list-wrapper` only renders ~11–12 `[role=option]` nodes at a time; some comboboxes append text on type instead of replacing.
**Related:** [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md), [./waits.md](./waits.md)
## Two gesture rules for antd context menus + submenus in the Library 26.07 report editor. (1) OPENING: `playwright-cli click <sel> right` does NOT open the metric context menu (zero .ant-dropdown nodes are created); only a real-pointer sequence works - mousemove to the target, then `playwright-cli mousedown right` + `mouseup right`. (2) SUBMENU: an ant submenu opens on genuine pointer MOTION, not on arrival. A single mousemove onto the submenu title leaves the popup .ant-dropdown-menu-submenu-hidden with all child rects 0x0, even though the parent reports visibility:visible and the child items already exist in the DOM with real text. Gliding in with 4-5 intermediate mousemoves flips it to submenu-open and gives the children real rects. Keyboard nav is a partial fallback: ArrowDown moves the root highlight (.ant-dropdown-menu-item-active) correctly, but ArrowRight only marks the submenu's first child active while the popup stays -hidden, and further ArrowDown/Enter no-op - so keyboard cannot reach a submenu child on this build.

```text
# open the ctx menu (real pointer, NOT `click <sel> right`)
playwright-cli mousemove 390 542; playwright-cli mousedown right; playwright-cli mouseup right

# open the submenu: GLIDE, don't jump - a single mousemove leaves the popup 0x0/-hidden
playwright-cli mousemove 420 570; playwright-cli mousemove 435 595
playwright-cli mousemove 448 612; playwright-cli mousemove 461 624; playwright-cli mousemove 472 625
# gate before clicking a child:
#   /submenu-open/.test(document.querySelector('.ant-dropdown-menu-submenu').className)
#   && child rect.width > 0   // 0x0 == not laid out yet, the click will miss
```

Evidence: an earlier run Stage-5, Library 26.07 report editor metric context menu (.ant-dropdown.report-ctx-menu.metric-ctx-menu) on tec-l-1183620
## A zero-option .mstr-rc-base-select dropdown is NOT ambiguous: read aria-expanded on the input plus the __empty-dropdown/'No Data' portal to separate a REAL empty list from a bare-click no-op that never opened.

```text
// Disambiguate 'dropdown returned 0 options' -> did it open, or no-op?
// The known trap says a bare click no-ops and yields zero options,
// 'indistinguishable from a real gap'. It IS distinguishable:
playwright-cli --raw eval '() => {
  const inp = [...document.querySelectorAll(".mstrmojo-AdvancedSortEditorReact input[aria-haspopup=listbox]")]
              .find(i => i.getAttribute("aria-expanded") === "true");
  const dd  = [...document.querySelectorAll("[role=listbox].mstr-rc-base-dropdown")].filter(d => d.offsetHeight > 0)[0];
  return {
    opened:        !!inp,                                   // false => the click no-opped (FALSE-ABSENT)
    realEmpty:     !!dd && /No Data/.test(dd.innerText)      // true  => genuinely empty (LICENSED EMPTY)
                   && !!dd.querySelector("[class*=__empty-dropdown]"),
    options:       dd ? [...dd.querySelectorAll("[role=option], li")].map(o => o.innerText.trim()) : null,
    notVirtualized: dd ? dd.scrollHeight === dd.clientHeight : null
  };
}'
// opened=true + realEmpty=true  -> report the empty as a real observation
// opened=false                  -> re-drive the pointer sequence; do NOT report absence
```

Evidence: an earlier run scenario-17 dashboard Advanced Sort modal (.mstrmojo-AdvancedSortEditorReact) on Advanced Sort Test Dashboard C6905BA4FA4929EC00121BBC1BBB8632, page 'only metric in row'. Rows-tab Sort-by dropdown returned zero options; probing showed aria-expanded=true on the input AND a visible portal rendering class mstr-rc-base-dropdown__empty-dropdown with innerText 'No Data'. Same probe on a populated dropdown returned aria-expanded=true with role=option children and no empty-dropdown class.
## playwright-cli eval has NO --arg flag - parameterised selector functions must inline the target string; the rejected call exits non-zero but changes nothing, so it masquerades as a no-op UI rather than a tooling error.

```text
# WRONG - exits 1 with 'Unknown option: --arg', page untouched, next read looks like a no-op UI
# playwright-cli eval "$(cat /tmp/pick.js)" --arg 'Flights Cancelled'

# RIGHT - inline the target, or template it into the file before eval
cat > /tmp/pick1.js <<'EOF'
() => {
  const TARGET = "Flights Cancelled";   // inlined, not passed
  const opts = [...document.querySelectorAll("[role=option], .mstr-rc-base-dropdown li")];
  const el = opts.find(o => (o.innerText||"").trim() === TARGET);
  if (!el) return { err: "not found", have: opts.map(o => o.innerText.trim()) };
  const r = el.getBoundingClientRect();
  const o = { bubbles:true, cancelable:true, clientX:r.left+r.width/2, clientY:r.top+r.height/2,
              view:window, pointerId:1, isPrimary:true, button:0 };
  ["pointerover","pointerenter","mouseover","mousemove"].forEach(t =>
    el.dispatchEvent(t.startsWith("pointer") ? new PointerEvent(t,o) : new MouseEvent(t,o)));
  ["pointerdown","mousedown","pointerup","mouseup","click"].forEach(t =>
    el.dispatchEvent(t.startsWith("pointer") ? new PointerEvent(t,o) : new MouseEvent(t,o)));
  return { clicked: TARGET };
}
EOF
playwright-cli --raw eval "$(cat /tmp/pick1.js)"
# vary the target by templating the file, e.g.:
#   sed 's/Flights Cancelled/Descending/' /tmp/pick1.js > /tmp/pickdesc.js
# ALWAYS re-read the control's value afterwards to prove the selection committed.
```

Evidence: an earlier run scenario-58. `playwright-cli eval '<fn>' --arg 'Flights Cancelled'` failed with `Unknown option: --arg` and printed the usage block; eval takes only (func, [element]). The failed call is a NO-OP that leaves page state untouched, so a following read shows the PREVIOUS state and reads as a legitimate 'nothing changed' result rather than a broken command. Verified the Advanced Sort dropdown was still open (ddOpen:true, 6 options) after the failed call, then re-ran with the target string inlined and the selection committed.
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

## Two traps in the `mstrd-Select` / `mstrd-CapsuleComboBox` family used by the Create/Edit Subscription dialog. (1) A **collapsed** `.mstrd-Select-dropdown` listbox stays in the DOM with a non-zero `offsetHeight`, and its `.mstrd-Option` children are enumerable even while closed — so a `offsetHeight > 0` probe reports every dropdown's options at once and reads as "the menu is open". Gate on the combobox's own `aria-expanded`, never on the listbox rect. (2) The Schedule picker (`.mstrd-ScheduleComboBox`) does **not** open when you click its inner `input[role=combobox]` (`aria-expanded` stays `false` with no error) — you must click the wrapper `.mstrd-CapsuleComboBox-host`.

```text
# open the Schedule picker (host, NOT the input)
playwright-cli click ".mstrd-ScheduleComboBox .mstrd-CapsuleComboBox-host"
playwright-cli --raw eval '() => document.querySelector(".mstrd-ScheduleComboBox .mstrd-CapsuleComboBox-input").getAttribute("aria-expanded")'   # must be "true"
playwright-cli click ".mstrd-ScheduleComboBox-list .mstrd-ScheduleComboBox-item-label:has-text('"'"'First of Month'"'"')"

# reliable open/closed test for any mstrd-Select
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=combobox]")].filter(e=>e.offsetHeight>0).map(e=>({v:e.textContent.trim(), open:e.getAttribute("aria-expanded")}))'
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_SnapshotByFormat), Library 26.08 Create Subscription dialog

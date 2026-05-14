**Purpose:** Bypass the `isTrusted` check in mstrmojo BI Web widgets — use `widget.captureDomEvent()` instead of `element.dispatchEvent()` for all programmatic DOM events.
**Related:** [../domain-skills/bi-web/dashboard-authoring.md](../domain-skills/bi-web/dashboard-authoring.md), [../domain-skills/bi-web/personal-views.md](../domain-skills/bi-web/personal-views.md), [../domain-skills/bi-web/report-authoring.md](../domain-skills/bi-web/report-authoring.md), [./waits.md](./waits.md)
## Cleanest viz-type probe on 26.06 dashboards is widget.roleDesc on each mstrmojo-VIBox. Filter window.mstrmojo.all for cssClass==='mstrmojo-VIBox' && offsetHeight>0; map v.roleDesc — returns human-readable type ('Grid','Vertical Bar Chart','KPI','Pie Chart',etc). Works identically on Library and BI Web. Class-based DOM probing fails for Grid (no distinctive child class) and cannot distinguish Bar Chart from Pie Chart (both render through the gm-* SVG framework with the same .gm-axis-line / .gm-grid-line-major classes).

```text
playwright-cli --raw eval "() => Object.values(window.mstrmojo.all).filter(w => w?.cssClass==='mstrmojo-VIBox' && w.domNode?.offsetHeight>0).map(v => ({ aria: v.domNode.getAttribute('aria-label'), key: v.key, roleDesc: v.roleDesc }))"
```

Why: Existing scenario-44 (PV_RemoveViz) inferred viz type by SVG presence + width — that disambiguates Grid vs Chart but cannot tell Bar from Pie or Line. roleDesc is the framework-canonical name and avoids brittle class probes.
Evidence: <run-id> scenario-45 PV_ChangeViz
## Why `dispatchEvent` is silently rejected

Every inline event handler in BI Web uses `mstrmojo.dom.captureDomEvent('widgetId','eventType',self,event)`. mstrmojo checks `event.isTrusted` and silently drops events where it is `false`. Synthetic events from `new KeyboardEvent(...)` or `new MouseEvent(...)` always have `isTrusted=false`.

Playwright's built-in `click` and `fill` produce trusted events and work fine. Only programmatic dispatch inside `playwright-cli eval` is affected.

## How to find the widget ID

Read the element's inline event handler attribute:

```javascript
const el = document.querySelector("input.mstrmojo-SearchBox-input");
el.getAttribute("onkeyup");
// → "mstrmojo.dom.captureDomEvent('mstr604','keyup',self,event)"
// Widget ID is "mstr604"
```

## Bypass pattern

```javascript
// WRONG — silently dropped (isTrusted=false)
element.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "y" }));

// RIGHT — route through the mstrmojo widget
const w = mstrmojo.all["mstr604"];
w.captureDomEvent("keyup", element, { type: "keyup", key: "y", keyCode: 89, target: element });
```

For click events on widget buttons:

```javascript
// Example: click the ObjectBrowser next-page button (mstr615)
mstrmojo.all["mstr615"].captureDomEvent(
  "click",
  document.getElementById("mstr615"),
  { type: "click", target: document.getElementById("mstr615") }
);
```

## When to use vs not use

| Scenario | Use |
|----------|-----|
| Trigger keyup/keydown on a search box | `captureDomEvent` |
| Click a widget button that ignores `element.click()` | `captureDomEvent` |
| Standard link/button click via playwright | `playwright-cli click` (trusted) |
| Text fill in an input | `playwright-cli fill` (trusted) |
| Navigation | `playwright-cli goto` |

## Minified global dispatcher (reference only)

```javascript
// Internal: mstrmojo.dom.captureDomEvent delegates to Ai()
function Ai(BQ, BO, BM, BP, BN) {
  var BL = mstrmojo.all[BQ];
  if (BL) { BL.captureDomEvent(BO, BM, BP, BN); }
}
```

**Gotcha:** Widget IDs (e.g. `mstr604`) are stable within a session but may change after a full page reload or a server upgrade. Always re-read the `on*` attribute to confirm the ID before relying on it.

**Gotcha — BI Web menubar degrades.** `playwright-cli click "text=File"` (and other top-bar items like the dashboard `File` / `Insert` menus) is reliable on a fresh page but starts silently no-op'ing after the canvas has handled a few in-canvas widget operations in the same session. Symptom: the click returns success, no menu opens, and the follow-up `click "text=Create Personal View..."` fails with `does not match any elements`. Recovery: walk up from the `<span class="text">File</span>` to the nearest mstrmojo widget id and click via `captureDomEvent` — the menu opens again. Same pattern then for the menu item (`a.mstrmojo-ui-Menu-item`).

## React rc_base dialogs — different pattern entirely

Not every dialog in BI Web is mstrmojo. An increasing share of 26.06 dialogs (e.g. the **Dashboard Formatting Properties** dialog opened from `FORMAT menubar → Dashboard Formatting...`) are React-based and use the `rc_base_…` and `ant-select` widget families. On these, `captureDomEvent` is the wrong tool — there is no owning mstrmojo widget for the input or button.

**How to recognize one:**
- The dialog root has a class like `mstr-dashboard-styles`, `mstr-rc-base-input…`, or contains `ant-select-selection-search-input`.
- The OK / Cancel controls are real `<button class="rc_base_button…">` elements (not `<div class="mstrmojo-WebButton">`).
- `<input>` parents carry `mstr-rc-base-input` classes.

**Set input value via the native setter:**
```javascript
// WRONG on a React rc_base input — React's controlled-input layer ignores the property write
input.value = '16';
input.dispatchEvent(new Event('change', { bubbles: true }));   // dialog still shows old value on OK

// RIGHT — use the native HTMLInputElement value setter so React's onChange fires
const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
input.focus();
nativeSetter.call(input, '16');
input.dispatchEvent(new Event('input',  { bubbles: true }));
input.dispatchEvent(new Event('change', { bubbles: true }));
```

**Click OK / Cancel via plain MouseEvent dispatch:**
```javascript
const okBtn = Array.from(document.querySelectorAll('button'))
  .find(e => e.offsetHeight > 0 && e.textContent.trim() === 'OK' && e.className.includes('rc_base_button'));
const r = okBtn.getBoundingClientRect();
['pointerdown','mousedown','pointerup','mouseup','click'].forEach(t =>
  okBtn.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left+r.width/2, clientY: r.top+r.height/2 })));
```

**Why:** React reads the value from the native setter trap, not from direct property assignment. mstrmojo's `captureDomEvent` requires a registered widget — these `<button>`s don't have one. Mixing the patterns produces dialogs where the input visually accepts the change but OK saves the original value (or vice-versa: OK fires but the field hasn't updated).

Verified on the Dashboard Formatting Properties → Titles font size input + OK button (<run-id> PV_StructuralRich). Same pattern is expected on other rc_base dialogs as they roll out — recognize by the class prefixes above.

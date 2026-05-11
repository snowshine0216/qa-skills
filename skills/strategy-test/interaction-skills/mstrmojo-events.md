**Purpose:** Bypass the `isTrusted` check in mstrmojo BI Web widgets — use `widget.captureDomEvent()` instead of `element.dispatchEvent()` for all programmatic DOM events.
**Related:** [../domain-skills/bi-web/dashboard-authoring.md](../domain-skills/bi-web/dashboard-authoring.md), [./waits.md](./waits.md)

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

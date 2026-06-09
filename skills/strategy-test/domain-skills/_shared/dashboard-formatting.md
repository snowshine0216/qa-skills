**Purpose:** Apply dashboard-level formatting — Theme switch, Palette switch, and per-property settings (font, size, color, padding) via the **Dashboard Formatting Properties** dialog. Cross-surface concept; BI Web mechanic verified, Library stub.
**Related:** [./README.md](./README.md), [./control-operations.md](./control-operations.md), [../bi-web/personal-views.md](../bi-web/personal-views.md), [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md)

## The shared concept

Dashboard-level formatting is everything that applies to the *whole dashboard* rather than a single control — themes, color palettes, default font, title/cell typography, background, padding, container fill. It is distinct from:

- **Per-control formatting** (one viz's font color, one selector's label) → use the control's kebab `Format` item, see [control-operations.md](./control-operations.md).
- **Per-textbox formatting on freeform overlays** (VITextBox font-size via Format → Textbox Options spinbutton) → not captured by Personal Views, see the freeform-overlay gotcha in [../bi-web/personal-views.md](../bi-web/personal-views.md).

Three entry points cover the dashboard-level surface:

1. **Themes** — preset typography + chrome bundles (Default, Classic, Custom).
2. **Palettes** — preset color sequences for series and accents (Vivid, Strategy, Business, etc.).
3. **Dashboard Formatting Properties** dialog — granular per-property: All Fonts, Title Bar fill, Titles font / size / color / weight, Title buttons, page size, padding.

All three route through the framework's update bus, so a Personal View saved afterwards **captures** the formatting state and replays it. Verified on 26.06 BI Web with PV_StructuralRich (<run-id>) — see [../bi-web/personal-views.md](../bi-web/personal-views.md) for the PV capture contract.

## BI Web (mstrmojo) — verified

The FORMAT menubar entry is `.item.mb.style`. Clicking it opens a single dropdown containing: Themes, Palettes, "Format Selected Container", "Dashboard Formatting...".

### Open the FORMAT menu

```javascript
const fmtMenu = Array.from(document.querySelectorAll('.item.mb.style')).find(e => e.offsetHeight > 0);
const r = fmtMenu.getBoundingClientRect();
['mousedown','mouseup','click'].forEach(t =>
  fmtMenu.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left+5, clientY: r.top+5 })));
// Items appear under .mstrmojo-ui-Menu-item-container — each is a .mstrmojo-ui-Menu-item.
```

### Apply a Theme

```javascript
const items = Array.from(document.querySelector('.mstrmojo-ui-Menu-item-container').querySelectorAll('.mstrmojo-ui-Menu-item')).filter(e => e.offsetHeight > 0);
const themeItem = items.find(e => e.textContent.trim() === 'Classic Theme');
let p = themeItem; while (p && !p.id) p = p.parentElement;
const w = window.mstrmojo.all[p.id];
const r = themeItem.getBoundingClientRect();
w.captureDomEvent('click', themeItem, { type: 'click', target: themeItem, button: 0, clientX: r.left+5, clientY: r.top+5 });
// → Surfaces an "Apply <Theme> Theme" confirmation dialog. Click Apply.
// → After Apply, a transient toast appears: "Would you like to revert the theme?"
//   DISMISS it (Undo would revert the change you just made).
```

### Apply a Palette

Palette items are in the same dropdown, below Themes. Clicking applies immediately — no confirm dialog and no revert toast.

```javascript
const paletteItem = items.find(e => e.textContent.trim() === 'Strategy');
// Same captureDomEvent dispatch as above.
```

### Granular formatting via Dashboard Formatting Properties

Click `Dashboard Formatting...` (the last item in the FORMAT menu). This opens a **React rc_base** dialog — NOT mstrmojo. Use the native value-setter pattern; the OK button is a plain `<button>`. Full pattern in [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md) § React rc_base dialogs.

```javascript
// Example: Titles font size 8 → 16
const sizeInput = Array.from(document.querySelectorAll('.mstr-dashboard-styles input[type=text]'))
  .find(i => i.offsetHeight > 0 && i.value === '8');
const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
sizeInput.focus();
nativeSetter.call(sizeInput, '16');
sizeInput.dispatchEvent(new Event('input',  { bubbles: true }));
sizeInput.dispatchEvent(new Event('change', { bubbles: true }));

// OK button — plain MouseEvent dispatch, not captureDomEvent.
const okBtn = Array.from(document.querySelectorAll('button'))
  .find(e => e.offsetHeight > 0 && e.textContent.trim() === 'OK' && e.className.includes('rc_base_button'));
const rr = okBtn.getBoundingClientRect();
['pointerdown','mousedown','pointerup','mouseup','click'].forEach(t =>
  okBtn.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, button: 0, clientX: rr.left+rr.width/2, clientY: rr.top+rr.height/2 })));
```

Available properties in the dialog: Background fill, Padding, Card vs Flat, Optimized-for (page size), All Fonts, Title Bar (fill color + opacity), Titles (line position + font + B/I/U/S + size + color + alignment), Title buttons (radius, size, icon color).

### Verify

```javascript
// After theme/palette/dashboard-formatting changes, the grid header background and the
// "Visualization 1" title font should reflect the change immediately. No reload needed.
// For PV capture verification, open the saved PV from My Subscriptions and confirm the
// styling re-applies on the replayed dashboard. See ../bi-web/personal-views.md.
```

## Library — stub

Library's modern editor exposes equivalent theme/palette/format controls (the modern Library dashboard editor is the BI Web canvas re-skinned). Concrete selectors for `MicroStrategyLibrary/app` are not yet captured. Likely path: similar React rc_base dialog under the Library FORMAT panel. Verify the same PV-capture behavior holds on Library before relying on it as a Library fixture.

### Library per-control Format-pane gotchas (26.07, BCED-4819)

When modifying a control's formatting via the Library FORMAT pane (`Text and Form` / `Title and Container` sub-tabs):

- **The font-size field (`.ant-input-number-input`, value like `8pt`) is a typing tar-pit.** `Ctrl+A`/`Delete`, triple-click-select, and `playwright-cli fill` all **APPEND** to the existing value (`8pt` + `24` → `824pt` → `82116pt`), and the bogus value silently **clamps to ~10000px** rather than being rejected. The AntD input also **rejects unit-suffixed fills** (`14pt` silently reverts) — fill a **plain integer** only if you must type it. Prefer changing format via the **B/I/U toggles + color swatches**, which commit cleanly and are easy to verify via `getComputedStyle` on the inner `.mstrmojo-DocSelector`.
- **B/I/U toggles** (`span.ant-tag.ant-tag-checkable` inside `.mstr-editor-toggle`) need a full **`mousemove → mousedown → mouseup`** pointer sequence — a single `playwright-cli click` and framework `.click()` both silently no-op. Verify via the `.ant-tag-checkable-checked` class.
- **Color swatches:** the HEX field does **NOT** commit via keyboard (Enter does nothing) — **click a palette swatch** instead. The arrow buttons order is `.color-picker-arrow-button` → `[0]` text colour, `[1]` Background, `[2]` Border.
- **Opening a second color picker while one is open re-targets the still-open picker**, not the newly-clicked label's picker — press `Escape` between pickers.

## Gotchas

- **Theme change triggers a "revert?" toast.** The toast appears at the top-left of the canvas after Apply. Choosing Undo silently rolls the theme back; Dismiss commits it. If your script proceeds without acknowledging the toast, subsequent clicks may target it instead of the canvas.
- **Vivid is the default palette on a fresh dashboard.** Selecting Vivid on a freshly-loaded DSH does nothing (it is already active). Pick a different palette to produce an actual change.
- **Dashboard Formatting Properties is React, not mstrmojo.** Mixing the two patterns silently fails: direct `input.value = x` updates the visible field but React keeps the old value, so OK saves the original. Use the native HTMLInputElement setter — see [../../interaction-skills/mstrmojo-events.md](../../interaction-skills/mstrmojo-events.md) § React rc_base dialogs.
- **Captured by Personal Views.** Confirmed on 26.06 BI Web. The freeform-overlay textbox spinbutton path is the **only** known formatting path that bypasses the update bus — dashboard-level formatting is fine.

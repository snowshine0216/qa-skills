**Purpose:** Create, run, edit, and delete Personal Views of BI Web dashboards, documents, and reports — lightweight saved-state snapshots (filters, selectors, prompt answers, pivots, sorts).
<<<<<<< Updated upstream
**Related:** [./README.md](./README.md), [./dashboard-authoring.md](./dashboard-authoring.md), [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [../_shared/control-operations.md](../_shared/control-operations.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md)
=======
**Related:** [./README.md](./README.md), [./dashboard-authoring.md](./dashboard-authoring.md), [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [../library/personal-views.md](../library/personal-views.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md)
>>>>>>> Stashed changes
## BI Web dashboard toolbar uses `.item.btn.undo` and `.item.btn.redo` div selectors; disabled state is conveyed by appending a 'disabled' class token (NO aria-disabled attribute). BI Web does NOT expose a separate Reset toolbar button — Reset is Library-only. Convert/Create-Personal-View lives in the File menu (`.mstrmojo-ui-Menu-item.item.createPersonalView`) and is always enabled.

```text
() => Array.from(document.querySelectorAll('.item.btn')).filter(e => e.offsetHeight > 0).map(b => ({ cls: b.className, text: b.textContent.trim().slice(0,40) }))
```

Why: Cross-surface divergence: Library and BI Web use entirely different toolbar grammars (mstr-nav-icon role=button + aria-disabled vs item btn div + disabled class token; Library exposes Reset as a top-level toolbar button while BI Web does not). Scenarios asserting toolbar gating must branch by surface. The absence of a BI Web Reset button is a real cross-surface UI gap, not a bug.
Evidence: scenario-60 toolbar-gating verification on BI Web PV_RemoveControl_Single (DSH_BasicGrid PV)
## BI Web toolbar .item.btn.undo / .item.btn.redo respond to plain element.click() — no captureDomEvent needed for these specific toolbar items

```text
const undo = document.querySelector('.item.btn.undo');
if (!undo.className.includes('disabled')) undo.click();
// Verify: undo.className includes 'disabled' iff stack empty
```

Why: Contrast with the menubar (File / Insert) where captureDomEvent IS needed once canvas has processed events (per existing mstrmojo-events.md note). For these toolbar buttons, plain .click() worked through the full test — no degradation observed.
Evidence: scenario-63 PV_RemoveControl_Single opened in BI Web after Library walk-back. Plain element.click() on the .item.btn.undo toolbar div successfully fires the BI Web undo handler — toolbar Undo class transitions to/from .disabled, Redo .disabled toggles symmetrically. After 2 deselects (Atlanta, Boston) and 2 Undo clicks, state returned to PV baseline with Undo disabled.
## What a Personal View captures

A Personal View is a copy of an object bound to a specific user. It persists:
- Filtering and view-filter selections
- Selector choices (element selectors, value selectors)
- Prompt answers
- Pivots and sorts

It does **not** capture design-mode changes (moving or adding controls). It is stored as a personal subscription and is visible only to the user who created it.

## Create a Personal View

The entry point varies by object type:

### Dashboard (Flash/HTML5 — top File menu)
```bash
# Run the dashboard first, then personalize (apply selectors, prompts, etc.)
playwright-cli click "text=File"
playwright-cli click "text=Create Personal View"
# If File menu is unavailable, use the toolbar icon:
playwright-cli click "[title='Create Personal View']"
```

### Document in Presentation Mode (hamburger menu)
```bash
# Click the hamburger / menu icon in the top-right of the document viewer
playwright-cli click ".mstrPresentationMenu, [aria-label='Menu']"
playwright-cli click "text=Create Personal View"
```

### Document in Design Mode or Editable Mode (Document Home menu bar)
```bash
playwright-cli click "text=Document Home"
playwright-cli click "[title='Create Personal View']"
```

> **26.06 documents:** the **Document Home** submenu exposes `Create Personal View` **only when the document is in Editable Mode** (the third toggle in the toolbar after Presentation Mode / Design / Editable Mode). From Design, click `Editable Mode` first → click `Document Home` → submenu now includes `Add to History List / Create Personal View / Share... / Print / Send Now... / Schedule Delivery / Excel / Export / Full Screen Mode`. The PV dialog is a native HTML form (textbox `Name:` + native `<button>OK`), unlike the dashboard PV dialog's `mstrmojo-WebButton` OK — `playwright-cli fill <textboxRef>` / `playwright-cli click <okBtnRef>` work directly without `captureDomEvent`. Used to build PV_Document against DOC_BaseReport (BCDA-9155).

### Report (toolbar icon)
```bash
# The toolbar icon is available after the report runs
playwright-cli click "[title='Create Personal View']"
```

### Save dialog (all types)
```bash
# After triggering Create Personal View, a dialog appears
playwright-cli fill "[name='name'], input[type='text']" "My Personal View Name"
playwright-cli click "button:has-text('OK')"
```

After saving, a confirmation message appears with a link to My Subscriptions.

### 26.06 build — captureDomEvent path (when fill/button selectors don't match)

On 26.06 BI Web, the File menu item is `Create Personal View...` (with ellipsis). The dialog's name input has no `name` attribute, and the OK control is a `mstrmojo-WebButton` div (not a `<button>`), so the generic selectors above silently no-op. After OK an Alert toast appears: `Your personal view was created successfully.` — dismiss it via the LAST visible OK Button widget.

```javascript
// 1. After clicking "Create Personal View..." from the File menu:
//    The dialog auto-fills the input with `<DashboardName> M/D/YYYY h:mm:ss AM/PM`.
const inp = Array.from(document.querySelectorAll('input[type=text]'))
  .find(e => e.offsetHeight > 0 && e.value && e.value.startsWith('<DashboardName>'));
const widget = window.mstrmojo.all[inp.id];
inp.value = 'PV_<MyName>';
widget?.set?.('value', 'PV_<MyName>');
inp.dispatchEvent(new Event('input',  { bubbles: true }));
inp.dispatchEvent(new Event('change', { bubbles: true }));

// 2. Click OK on the Personal View dialog (last visible OK = the dialog's OK).
const okBtns = Array.from(document.querySelectorAll('.mstrmojo-Button-text, .mstrmojo-WebButton'))
  .filter(e => e.offsetHeight > 0 && e.textContent.trim() === 'OK');
const okEl = okBtns[okBtns.length - 1];
let p = okEl; while (p && !p.id) p = p.parentElement;
const w = window.mstrmojo.all[p.id];
const r = okEl.getBoundingClientRect();
w.captureDomEvent('click', okEl, { type: 'click', target: okEl, button: 0, clientX: r.left+5, clientY: r.top+5 });

// 3. Dismiss the success Alert (same `last-visible-OK` pattern fires again on the alert).
```

**Why:** Without `widget.set('value', …)` the model keeps the stale default name and the server saves the wrong PV name. Without the captureDomEvent on the LAST OK Button widget, the click bubbles into the dashboard canvas instead of the dialog. The same `last-visible-OK` re-find works for the success toast.

## Run a Personal View

Personal Views are accessed via My Subscriptions — not from the folder tree.

### Direct URL (BI Web — fastest)

```bash
# Once logged into a project, jump straight to the Subscriptions page.
playwright-cli goto "$QA_BI_DEFAULT_URL/servlet/mstrWeb?evt=3031&src=mstrWeb.3031"
# Page title: "My Subscriptions. Strategy"
```

### Section layout

The page lists four sections in fixed order, each in its own `<table>`:

1. **Shared links**
2. **Personal view subscriptions**  ← PVs live here
3. **History List Subscriptions**
4. **E-mail Subscriptions**

Same-named subscriptions can appear in multiple sections (e.g. a History List subscription named like a PV); only the second-section row opens as a PV.

### Click the PV name (not the dataset cell)

The "Subscription Name" cell is a `<td>` with `cursor: pointer` and an `onclick` handler — **not** an `<a>` tag. Selectors looking for a link will silently miss.

```bash
# By visible text (preferred when names are unique)
playwright-cli click "text=My Personal View Name"

# By row + column when names collide across sections
playwright-cli click "tr:has-text('My Dashboard Name') td:nth-child(2)"

# Library-style fallback (post-login menu, also works in BI Web header)
playwright-cli click "[aria-label='MicroStrategy icon'], img[alt='MicroStrategy icon']"
playwright-cli click "text=My Subscriptions"
playwright-cli click "text=My Personal View Name"
```

### Readiness signal after click

Clicking the PV name navigates to `/MicroStrategy/servlet/mstrWeb` with **no query string**, and the page title becomes the underlying object's name (e.g. `DSH_MultiDataset. Strategy`) — **not** the PV name. Do not wait on URL params or a title that includes the PV name; both conditions never trigger.

```bash
# Wait for the dashboard runtime to initialize, then verify by underlying-object title.
playwright-cli --raw eval '() => ({
  url: location.href,                       // ends with /servlet/mstrWeb (no query)
  title: document.title,                    // "<DashboardName>. Strategy"
  hasMstrmojo: !!window.mstrmojo            // true once mstrmojo widgets are live
})'
```

## Edit or Delete a Personal View

```bash
# Open My Subscriptions (same as above)
playwright-cli click "[aria-label='MicroStrategy icon'], img[alt='MicroStrategy icon']"
playwright-cli click "text=My Subscriptions"

# Delete: check the Unsubscribe checkbox and click Unsubscribe
playwright-cli check "tr:has-text('My Personal View Name') input[type='checkbox']"
playwright-cli click "button:has-text('Unsubscribe')"

# Rename: click the Edit icon for the row
playwright-cli click "tr:has-text('My Personal View Name') [title='Edit']"
playwright-cli fill "input[name='name']" "New Name"
playwright-cli click "button:has-text('OK')"
```

## Gotchas

- **Design-mode changes are not saved (pre-26.06 only).** On pre-26.06 builds, only data-state changes (selectors, prompts, filters) are captured. Moving or adding controls requires a real save (Save As). On 26.06+, structural changes (AddViz, RemoveControl, ChangeViz, CopyLayout, etc.) **are** captured when made through the standard authoring UI — this is the core of BCDA-9155.
- **Manipulations must come through the framework update bus to be captured.** Programmatic mutations via JS that bypass the widget's own command path (e.g. `list.singleSelect(idx)`, `widget.set('selectedIndex', ...)`, directly setting `value`) update the model but do NOT fire the manipulation event the dashboard records into the PV. The saved PV will replay as the BASELINE state, not as your intended captured state.
  - **Path that DOES capture (preferred):** invoke the widget's own kebab-menu item closure — `widget.menuBtnInfo.menuCfg.menus.find(m => m.n === "Delete").fn()` (and analogues for Sort, Include/Exclude, etc.). This runs the exact code a real menu click would, going through `createDeleteUpdate` and the update bus. Used to build PV_RemoveControl_Single/Double/Triple, PV_RemoveViz, and PV_ChangeViz — see [../_shared/control-operations.md](../_shared/control-operations.md) for the full recipe and BI Web ↔ Library framing.
  - **Other paths that DO capture:** Undo / Redo via the toolbar `.item.btn.undo` / `.item.btn.redo` buttons (clicked through `captureDomEvent`), Insert Viz Gallery + variant tile (real mouse coords), File-menu Create Personal View dialog.
  - **Filter / selector value selection via `captureDomEvent` on the LinkList widget DOES capture** when the FilterBox is a freshly-inserted Element/Value Filter (see [./filter-panel.md](./filter-panel.md) Step 1–4 to build the dashboard). The LinkList's `onclick` reads the target element's `idx` attribute via `getItemFromTarget`, then routes through `doItemSelect → singleSelect` AND fires the FilterBox's manipulation-tracking listener. Used to build PV_ChangeFilter on DSH_BasicFilter (Region multi-select):

    ```javascript
    const fb = Object.values(window.mstrmojo.all).find(
      w => w?.cssClass === 'mstrmojo-FilterBox' && w.domNode?.offsetHeight > 0 && w.title === 'Region');
    const ll = fb.domNode.querySelector('.mstrmojo-vi-sel-LinkList');
    let llp = ll; while (llp && !llp.id) llp = llp.parentElement;
    const llW = window.mstrmojo.all[llp.id];

    const norm = s => s.replace(/\xA0/g, ' ').trim();
    const wrapper = Array.from(ll.querySelectorAll('.item-wrapper'))
      .filter(e => e.offsetHeight > 0)
      .find(e => norm(e.textContent) === 'Central');
    const r = wrapper.getBoundingClientRect();
    llW.captureDomEvent('click', wrapper, { type: 'click', target: wrapper, button: 0, clientX: r.left+r.width/2, clientY: r.top+r.height/2 });
    ```

    Verify by reading `llW.getSelectedItems().map(i => i.n)` and the grid's text content — the bound viz re-renders with the filter applied. **Notes:** (1) `singleSelect(idx)` and real-mouse pixel clicks at the wrapper rect both still fail to capture — `captureDomEvent` on the LinkList widget itself is the working path. (2) On a multi-select FilterBox, the first click off baseline TOGGLES rather than single-selects, so the captured PV may represent a "all-except-X" state rather than "only X". Plan the click sequence accordingly.
  - **Dashboard-level formatting (Theme, Palette, Dashboard Formatting Properties) DOES capture.** Cross-surface concept; full recipe in [../_shared/dashboard-formatting.md](../_shared/dashboard-formatting.md). Used to build PV_StructuralRich (BCDA-9155) on DSH_MultiLayout with formatting-only manipulations — Classic Theme + Strategy palette + Titles font size 8 → 16 — and replays correctly.
  - **Paths that still need a real human click (so far):**
    - **FormattingSize on freeform overlay textbox** (VITextBox font-size or width/height set via the Format → Textbox Options panel) — driving the Increase/Decrease Value spinbutton increments `aria-valuenow` (e.g. 10pt → 15pt) but never fires the FormattingSize update; the resulting PV replays at the baseline font size. This is *narrower* than it sounds: dashboard-level font-size changes (see the Dashboard Formatting bullet above) DO capture. The Title and Container panel has no explicit width/height fields; size is canvas-resizer territory. Likely path that DOES capture: a real-cursor drag on the on-canvas resizer handles after selecting the textbox — not yet verified. If you find a programmatic path, capture it in `drafts/inbox.md`.
- **Entry point differs by mode.** A document opened in Design Mode uses "Document Home" → toolbar icon; Presentation Mode uses the hamburger menu. Confirm the current mode before scripting.
- **My Subscriptions is the only run surface.** Personal Views do not appear in shared folder trees — only in the user's My Subscriptions page under "Personal View Subscriptions".
- **Per-user scope.** Personal Views belong to the authenticated user. Admin-level browser automation needs a user account that can receive subscriptions.
- **Sibling PVs from the same dashboard are independent reads.** Building a second PV from a dashboard (e.g. PV_Sibling_Same_Dashboard from DSH_BasicGrid, after PV_RemoveControl_Single is already saved) does NOT require deleting or accounting for the prior PV. Each `evt=3140&documentID=...` open starts from the dashboard's persisted baseline — prior PVs have zero effect on the editor state. Useful for "cross-PV isolation" or cache-isolation fixture sets that need multiple PVs off one dashboard.

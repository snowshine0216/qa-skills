**Purpose:** Create, run, edit, and delete Personal Views of BI Web dashboards, documents, and reports — lightweight saved-state snapshots (filters, selectors, prompt answers, pivots, sorts).
**Related:** [./README.md](./README.md), [./dashboard-authoring.md](./dashboard-authoring.md), [./document-authoring.md](./document-authoring.md), [./report-authoring.md](./report-authoring.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md)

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

```bash
# Navigate to My Subscriptions from any page
playwright-cli click "[aria-label='MicroStrategy icon'], img[alt='MicroStrategy icon']"
playwright-cli click "text=My Subscriptions"
# In the "Personal View Subscriptions" section, click the view name
playwright-cli click "text=My Personal View Name"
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

- **Design-mode changes are not saved.** Only data-state changes (selectors, prompts, filters) are captured. Moving or adding controls requires a real save (Save As).
- **Entry point differs by mode.** A document opened in Design Mode uses "Document Home" → toolbar icon; Presentation Mode uses the hamburger menu. Confirm the current mode before scripting.
- **My Subscriptions is the only run surface.** Personal Views do not appear in shared folder trees — only in the user's My Subscriptions page under "Personal View Subscriptions".
- **Per-user scope.** Personal Views belong to the authenticated user. Admin-level browser automation needs a user account that can receive subscriptions.

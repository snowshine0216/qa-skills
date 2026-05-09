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

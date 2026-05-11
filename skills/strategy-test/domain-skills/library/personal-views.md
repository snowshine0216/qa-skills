**Purpose:** How Personal Views (PVs) appear on the Library Subscriptions grid — what's clickable, what isn't, and why they're effectively read-only here.
**Related:** [./README.md](./README.md), [./subscriptions.md](./subscriptions.md), [../bi-web/personal-views.md](../bi-web/personal-views.md)

## Where they live

Personal Views are listed in the same `grid "Subscriptions"` as scheduled subscriptions on `/MicroStrategyLibrary/app` (see [./subscriptions.md](./subscriptions.md)). They are **not** in the Bookmarks sidebar tab and have **no folder-tree entry**.

## Row shape

A Personal View row is identifiable by the literal string `Personal View` filling **both** the Type and the Schedule columns:

```
| Subscription Name           | Content                  | Type           | Schedule       | Next Delivery | Actions     |
| PV_AddDataset               | Dashboard DSH_MultiDataset | Personal View | Personal View  | N/A           | Unsubscribe |
```

Filter to PV-only via the funnel:

```bash
playwright-cli click "button[aria-label='Subscription Filters']"
playwright-cli click "tab:has-text('Type')"
playwright-cli click "li:has(label:has-text('Personal View')) button:has-text('only')"
playwright-cli click "button:has-text('Apply')"
```

## Behavior depends on Library release

The PV row gained navigation in **26.06**. Always check `mstrConfig.appVersion` (or the build banner) before assuming a behavior.

### Pre-26.06 — read-only

- **Only `Unsubscribe` is in the actions cell.** No `Run Now`, no `Edit` — even on hover.
- **Subscription Name cell is plain text** (`generic`, no `link` / `button` role, `cursor: auto`). Clicking, double-clicking, and right-clicking do nothing — no navigation, no context menu.
- **Content cell is also non-interactive.** The dashboard/report icon + name is `<img> + text` only; it is **not** an anchor to the source object.
- **Hover does not reveal additional actions** — just the standard row highlight. Unlike scheduled-sub rows there's no overflow `(...)` menu.

```bash
# Verify pre-26.06: only Unsubscribe button in actions cell
playwright-cli --raw eval "() => {
  const r = Array.from(document.querySelectorAll('[role=row]'))
    .find(e => /Personal View/.test(e.textContent || ''));
  return Array.from(r.querySelectorAll('button')).map(b => b.getAttribute('aria-label') || b.textContent.trim());
}"
# → ['Unsubscribe']  on pre-26.06
```

### 26.06 and beyond — clickable

The Subscription Name (and Content) cells become navigable. Clicking the row name opens the source object with the saved Personal View state applied — no detour through BI Web required. The Unsubscribe action remains.

```bash
# 26.06+: open the PV by clicking the name cell
playwright-cli click "[role=row]:has-text('PV_AddDataset') [role=gridcell]:nth-child(1)"
# Then verify navigation completed (URL changes off /app to the object route)
playwright-cli --raw eval "() => location.pathname"
```

When scripting cross-version, branch on a feature probe rather than the version string — try a click on the name cell once and fall back to the BI Web flow ([../bi-web/personal-views.md](../bi-web/personal-views.md)) if the URL didn't change.

## Library-native saved view-state

Library's modern equivalent for "save the current view-state and reuse it" is **Bookmarks** — see the Bookmark combobox in [./subscriptions.md](./subscriptions.md) § Edit Subscription dialog. Personal Views remain a parallel concept (the Subscriptions grid lists both); 26.06 just makes PV rows navigable from this surface.

## Gotchas

- **Pre-26.06: don't loop trying to click PV rows.** The cells have no click handlers on older builds; retrying with different selectors / coordinates / right-click won't change the outcome. Treat the row as informational + Unsubscribe-only.
- **26.06+: a click on the name cell navigates immediately** — the URL changes off `/MicroStrategyLibrary/app`. Snapshot before+after if a later step expects to still be on the Subscriptions grid.
- **Don't confuse PV rows with Bookmark-bound subscriptions.** A scheduled Email subscription whose `Bookmark` field references a saved bookmark still has Type = `Email` (not `Personal View`) and full Run/Edit/Unsubscribe actions.
- **`Schedule` cell does not mean "schedule named Personal View".** It is a sentinel string the Library reuses because PVs are not scheduled.
- **Filter persists across reloads** for the session. Clear via `Subscription Filters → Clear All Filters` if a later step expects the full list.

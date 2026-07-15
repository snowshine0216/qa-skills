**Purpose:** Library Subscriptions surface — grid layout, type filter, and Edit dialog. Covers what's visible per row, which subscription types exist, and which fields the Edit panel exposes.
**Related:** [./README.md](./README.md), [./personal-views.md](./personal-views.md), [../../interaction-skills/dialogs.md](../../interaction-skills/dialogs.md), [../bi-web/personal-views.md](../bi-web/personal-views.md)
## In Browse Folders, Create Snapshot for a multi-selection lives ONLY in the right-click context menu; there is no multi-select action toolbar at all, so the toolbar create-multi-snapshots action is structurally absent.

```text
toolbar (ABSENT): [data-feature-id="library-item-multi-select-bar-create-multi-snapshots"] | context-menu (PRESENT): [data-feature-id="library-item-context-menu-create-multi-snapshots"] text 'Create Snapshot'
```

Evidence: Browse Folders tab (library-sidebar-content-discovery), selected 1 Report + 1 Dashboard via per-row checkboxes. DOM scan: [data-feature-id='library-item-multi-select-bar-create-multi-snapshots'] returned 0 matches and NO multi-select action bar element exists at all (allMulti count 0; only per-row mstrd-DossierRowActionBar with favorite + library-item-context-menu-trigger). A dispatched contextmenu event on a selected row opened the multi-select ContextMenu ('2 items' header) whose Create Snapshot item is [data-feature-id='library-item-context-menu-create-multi-snapshots'] with text 'Create Snapshot'. Confirmed toolbar=false, context-menu=true in a single eval and a screenshot.
## Create Snapshot batches complete in ~1.4s for 3 objects, so a literal 'mid-batch / still-creating' precondition cannot be reproduced through the multi-select UI (re-selecting a second batch takes >10s with 2-4s pacing).

```text
observer log: creating@08:33:42.953 -> ready@08:33:44.399 (delta ~1446ms)
```

Evidence: In-page MutationObserver on the notification area captured batch-1 lifecycle: 'Creating snapshots - 3 ...' at 08:33:42.953Z then terminal 'Snapshots ready - 3 ...' at 08:33:44.399Z — a 3-object Create Snapshot batch reaches terminal state in ~1.4s.
## URL and entry

The Subscriptions page renders at the plain Library root:

```
https://<host>/MicroStrategyLibrary/app
```

There is **no hash, no query, no path segment** that identifies "subscriptions" — the SPA owns the route internally. `location.href`, `location.hash`, and `location.search` are all empty after navigation. Verify you're on the page by checking for the grid header `Subscription Name`, not by URL parsing.

Reach it from any other Library page via the user avatar (top-right) → `My Subscriptions`.

## Grid columns

```
| Subscription Name | Content | Type | Schedule | Next Delivery | (actions) |
```

- **Subscription Name** — caption set when the subscription was created (often `<ContentName> <timestamp>`)
- **Content** — image (Dashboard / Report / Document) + content object name
- **Type** — delivery channel: `Email`, `Mobile`, `File`, `FTP`, `Print`, `Cache`, `History List`, `Alert`, `Personal View`
- **Schedule** — schedule name (`Books Closed`, `First of Month`, …) OR the literal string `Personal View` for PV rows
- **Next Delivery** — formatted date OR `N/A` (alerts and Personal Views are `N/A`)
- **Actions** — `Run Now`, `Edit`, `Unsubscribe` for scheduled subs; **only `Unsubscribe`** for Personal View rows (see [./personal-views.md](./personal-views.md))

The action buttons live in the last gridcell and are visible without hover; hover only adds visual highlight, not new buttons.

```bash
# Find a row by visible text and click an inline action
playwright-cli snapshot   # locate row ref by name
playwright-cli click <Edit-button-ref>      # opens the right-side Edit panel
playwright-cli click <Run-Now-button-ref>   # triggers immediate delivery
playwright-cli click <Unsubscribe-button-ref>  # confirms and removes
```

## Subscription Type filter

The funnel icon next to the page heading is `button "Subscription Filters"`. Clicking it opens a `dialog "Filters"` with two tabs: **Content** and **Type**.

The **Type** tab lists every channel as a checkbox with a sibling `only` button:

```
Personal View · History List · Cache · Alert · Mobile · Email · File · FTP · Print
```

```bash
# Filter to one type only (e.g., Personal View)
playwright-cli click "button[aria-label='Subscription Filters']"
playwright-cli click "tab:has-text('Type')"
playwright-cli click "li:has(label:has-text('Personal View')) button:has-text('only')"
playwright-cli click "button:has-text('Apply')"
```

`Apply` and `Clear All Filters` start `disabled` and enable as soon as one selection differs from the current filter state.

## Edit Subscription dialog

Clicking `Edit` on a row slides in a right-side panel `dialog "Edit"` (heading `Edit`, close button top-right, action buttons `Cancel | Unsubscribe | Save` at the bottom). The visible fields **depend on the subscription Type and content kind** — there is no fixed schema. Common fields observed:

| Field | Widget | Notes |
|---|---|---|
| Name | textbox | Always present |
| Send Through | combobox | Often `disabled` (channel is fixed at create time) |
| Target Device | combobox | Mobile only (Apple Push, GCM, …) |
| Highlight Metric | combobox + format button (`1234.567`) | Alert subscriptions |
| Condition | metric expression builder (`Cost2 Does not equal 0`) | Alert subscriptions |
| **Bookmark** | combobox listing `MY BOOKMARKS` | Dashboard/Document subs — **this is how Library captures saved view-state** (NOT a Personal View dropdown). See "Bookmark vs Personal View" below. |
| Schedule | combobox | `Books Closed`, `First of Month`, etc. |
| Define notification content | switch + textbox | Mobile notifications |
| Deliver to | recipient picker (`Add Recipients` combobox) | All channels |
| Send preview now to all recipients | checkbox | Email/Mobile |

Open the dialog and read fields lazily; do not assume a particular field is present without snapshotting first.

## Bookmark vs Personal View

In the Edit dialog the **Bookmark combobox** is what wires a saved view-state to a scheduled subscription. The dropdown opens a `dialog "Bookmark"` with one expandable `MY BOOKMARKS` group of radios; users pick exactly one.

This is the modern Library-native mechanism — the legacy BI Web "Personal View" concept survives in the Subscriptions grid as a separate Type with its own row format (see [./personal-views.md](./personal-views.md)), but Library no longer creates new ones from this surface.

## Gotchas

- **URL never changes** while you tab between Library pages — `location.href` stays at `/MicroStrategyLibrary/app`. Don't gate steps on URL.
- **Edit dialog button labels are localized.** Match by visible text in your locale or by structural position (`button:nth-of-type(...)` inside the dialog footer).
- **`Send Through` is often disabled** because channel is immutable post-create. Don't try to fill it.
- **Bookmark dropdown only shows `MY BOOKMARKS` for the current user** — it does not list other users' bookmarks even for admins.
- **Personal View rows have no Edit/Run-Now actions** and are not navigable from the grid (see [./personal-views.md](./personal-views.md) for the full read-only contract).

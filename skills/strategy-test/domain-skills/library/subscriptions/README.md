**Purpose:** Library Subscriptions surface — index. Start here, then read only the sub-topic
your task touches. Split out of a single 533-line `subscriptions.md` under the Topic Growth Rule
when the BCIN-8194 pilot's findings would have taken it past 1500.

**Related:** [../README.md](../README.md), [../personal-views.md](../personal-views.md), [../../../interaction-skills/dialogs.md](../../../interaction-skills/dialogs.md), [../../bi-web/personal-views.md](../../bi-web/personal-views.md)

## Topic map

| file | read it when |
|---|---|
| [entry-points.md](entry-points.md) | you cannot find `Subscribe to …` in the Share menu, or you need the grid's URL |
| [create-and-edit-dialog.md](create-and-edit-dialog.md) | anything about the Type control, the dialog's fields, or a field that reads as missing |
| [email-notification.md](email-notification.md) | the Email Notification switch, Email Subject, or a DELIVERY field that vanished |
| [schedule-and-recipients.md](schedule-and-recipients.md) | Subscribe stays disabled, or a recipient/location picker returns nothing |
| [grid-and-row-actions.md](grid-and-row-actions.md) | a row is missing, or Run Now / Edit / Unsubscribe reads as a dead button |
| [snapshot-and-create.md](snapshot-and-create.md) | Snapshot-type subscriptions, or Create Snapshot from Browse Folders |
| [bursting.md](bursting.md) | any scenario that needs a bursting-enabled subscription — read BEFORE attempting one |
| [rest-api.md](rest-api.md) | you need a shape the UI cannot author, or an oracle that avoids the DOM entirely |
| [delivery-oracles.md](delivery-oracles.md) | proving a subscription actually delivered |
| [alerts.md](alerts.md) | Alert subscriptions |
| [localization.md](localization.md) | locale-parameterised assertions |

## Orientation

## A privilege-gated scenario (AC5: 'user without Subscribe to email privilege') can be dispatched to an execution unit whose Environment Pool/credential env vars provision only the single default (fully-privileged) account, with no restricted-persona slot at all - the scenario is then structurally unexecutable without either switching accounts (forbidden by the run's 'do not switch accounts' / one-login-attempt-cap rules) or guessing credentials (also forbidden). This is a fixture/dependency gap, not a product defect: the account (USR_NoEmailPriv) exists in inventory but its credentials were never wired into this unit's Environment Pool.

```text
env | grep '^QA_' | sort   # => only QA_LIBRARY_DEFAULT_USER=mstr1 and QA_LIBRARY_DEFAULT_PASS; no QA_LIBRARY_<RESTRICTED-SLOT>_* vars present for USR_NoEmailPriv
```

Evidence: Task's Environment Pool section listed only one role/slot row (library.default -> mstr1), and env scan (env | grep ^QA_) found only QA_LIBRARY_DEFAULT_USER/PASS. Scenario CMP-3/[AC5] requires 'a user without the Subscribe to email privilege' (USR_NoEmailPriv, object_id 2BF6C9548E422B030BB7B083D0077874 per objects_to_create/metadata.json) to inspect the subscription Type selector. mstr1 was independently confirmed to HOLD the Subscribe to email privilege in this same run (campaign_4ba7a04b:master observed Type defaulted to Email with options Email(selected)/File/FTP/Snapshot for mstr1 on DSH_SnapshotCapable), so mstr1 cannot stand in for the restricted persona, and the run gave this unit no credentials for any other account.

## URL and entry

The Subscriptions page renders at the plain Library root:

```
https://<host>/MicroStrategyLibrary/app
```

There is **no hash, no query, no path segment** that identifies "subscriptions" — the SPA owns the route internally. `location.href`, `location.hash`, and `location.search` are all empty after navigation. Verify you're on the page by checking for the grid header `Subscription Name`, not by URL parsing.

In Library 26.08, reach it from the left sidebar with
`[data-feature-id="library-sidebar-subscriptions"]` (visible label `Subscriptions`). The
user-avatar → `My Subscriptions` route is legacy and incorrect for 26.08.

Navigation succeeds when the subscription grid headings render **or** the clean
`No Subscriptions` empty state renders, provided no authentication/environment error is
visible. A fixture-specific check remains stricter: it must find the expected owner-bound
row and cannot pass from the empty state alone.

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

## `qa8194-noemail` authenticates successfully (credentials accepted, `location.href` briefly reaches `/MicroStrategyLibrary/app`) but cannot reach a usable Library home at all — the SPA immediately 403s on `GET /api/sessions/privileges`, `GET /api/v2/library?outputFlag=FILTER_TOC&outputFlag=INCLUDE_ACG_INFO&applicationId=...`, and `GET /api/library/shortcutGroups`, surfacing an `alertdialog "No Access"` ("You do not have privilege to perform this action."). Clicking its `OK` button does not dismiss to a degraded home — it redirects straight back to `/auth/ui/loginPage` with a blank login form, i.e. the session is terminated, not just a blocked widget. This is a broader access gap than "missing Subscribe to Email privilege only" and blocks this account from ANY Library-surface scenario, not just the subscription Type-selector check it was provisioned for (campaign_72803d26:master / CHK-5, CHK-6). Per the login-attempt cap (≤1 attempt per the ~5-failed-login lockout risk), this was not retried — the scenario was reported `blocked` / `DEPENDENCY_BLOCKED` instead.

```text
console: [ERROR] Failed to load resource: the server responded with a status of 403 () @ .../api/sessions/privileges
console: [ERROR] Failed to load resource: the server responded with a status of 403 () @ .../api/v2/library?outputFlag=FILTER_TOC&outputFlag=INCLUDE_ACG_INFO&applicationId=C2B2023642F6753A2EF159A75E0CFF29
console: [ERROR] Failed to load resource: the server responded with a status of 403 () @ .../api/library/shortcutGroups
alertdialog "No Access": "You do not have privilege to perform this action." buttons [Show details, OK, Send Email]
click OK -> redirect to /auth/ui/loginPage (blank form, session gone)
```

Evidence: BCIN-8194 scenario campaign_72803d26:master, dedicated playwright-cli session qa-8194-noeml, tec-l-1183620, user qa8194-noemail

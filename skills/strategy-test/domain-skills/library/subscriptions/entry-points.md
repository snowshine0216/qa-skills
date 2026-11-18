**Purpose:** Reaching the Create Subscription dialog at all — the Share-menu items, the add-to-library gate that hides them, and where the grid itself lives.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [email-notification.md](email-notification.md), [schedule-and-recipients.md](schedule-and-recipients.md), [grid-and-row-actions.md](grid-and-row-actions.md), [bursting.md](bursting.md), [snapshot-and-create.md](snapshot-and-create.md), [rest-api.md](rest-api.md), [delivery-oracles.md](delivery-oracles.md), [alerts.md](alerts.md), [localization.md](localization.md)

## The Library Share menu for a REPORT does not expose 'Subscribe to Report' until the report has been added to the user's Library. Before that, the menu lists only Share Report / Manage Access / Export to Excel|Google Sheets|CSV|PDF and there is NO error - it reads exactly like 'this build has no report subscriptions'. Clicking [data-feature-id=navbar-add-to-library-report] (aria-label 'Add to library: ...') makes the item appear on the very next open of the same menu. The add-to-library button REMOVES itself from the navbar once used, so its absence is the positive oracle that the object is already in the library.

```text
# 1. gate check - the add-to-library button only exists while the object is NOT in the library
playwright-cli --raw eval '() => [...document.querySelectorAll("[data-feature-id]")].filter(e=>e.offsetHeight>0).map(e=>e.getAttribute("data-feature-id"))'
# contains navbar-add-to-library-report  => NOT yet subscribable
playwright-cli click '[data-feature-id="navbar-add-to-library-report"]'; sleep 8
# 2. re-open Share; the item is now present
playwright-cli click '[data-feature-id="navbar-share"]'; sleep 4
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrd-DropdownMenu-main li")].map(e=>e.innerText.trim())'
# => [..., "Subscribe to Report"]
# 3. a `li:has-text("Subscribe to Report")` click NO-OPs; tag the li then click the tag
playwright-cli --raw eval '() => {const it=[...document.querySelectorAll(".mstrd-DropdownMenu-main li")].find(e=>e.innerText.trim()==="Subscribe to Report"); it.setAttribute("data-qa-subscribe","1");}'
playwright-cli click '[data-qa-subscribe="1"]'   # => .mstrd-SubscriptionDialog 'Create Subscription'
```

Evidence: an earlier run run 20260728T100433Z-e4466533, unit RPT_Subscribable, report 83C38ADC3C4E364A295C0BA08651F135, Library 26.08 tec-l-1183620

## CORRECTION to `subscriptions.md` ("Reach it from any other Library page via the user avatar (top-right) -> `My Subscriptions`"). In Library 26.08 the account menu (`[data-feature-id="navbar-account"]`) has **no subscriptions entry at all** — its items are `account-applications-select · account-preferences-select · account-start-tutorial · account-manage-my-learning · account-help-link · account-logout`. Subscriptions moved to the **left sidebar** as `[data-feature-id="library-sidebar-subscriptions"]` (visible label `Subscriptions`, not `My Subscriptions`). The full 26.08 sidebar inventory is `library-sidebar-{all,favorites,recents, snapshots,bookmarks,groups-toggle-expand,group-option,my-groups-add,insights,subscriptions,hyper-cards, data-models,content-discovery,admin-link}`. Note `library-sidebar-snapshots` is a **content** view (Library snapshots of dashboards) and is NOT the subscriptions grid — do not confuse the two when verifying a snapshot *subscription*.

The user-avatar → `My Subscriptions` route is therefore **legacy and incorrect for 26.08**.
For navigation-only checks, either visible grid headings or the clean `No Subscriptions`
empty state is a valid settled page oracle when no authentication/environment error is
visible. Fixture-specific checks must still find their owner-bound row.

```text
playwright-cli goto "$LIB/MicroStrategyLibrary/app"
playwright-cli click '[data-feature-id="library-sidebar-subscriptions"]'
sleep 8
# oracle: grid rows are [Subscription Name | Content | Type | Schedule | Next Delivery | actions]
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=row]")]
  .filter(e=>e.offsetHeight>0 && /SUB_/.test(e.textContent))
  .map(r=>[...r.querySelectorAll("[role=gridcell]")].map(c=>c.textContent.trim()))'
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_SnapshotLegacySendContent), Library 26.08 on tec-l-1183620.

## `Subscribe to Dashboard` (`[data-feature-id="share-subscribe"]`) is **absent from the Share menu for any dashboard that is not in the current user's Library** — the menu ends at `share-download-dashboard` and a `playwright-cli click '[data-feature-id="share-subscribe"]'` fails with `does not match any elements`, which reads like a missing-permission problem but is not. Click `[data-feature-id="navbar-add-to-library-dossier"]` ("Add to Library") first; the Share menu then grows the Subscribe entry. This bites whenever a fixture must be built against a *shared* dashboard that the test user has never added. Separately: the Library sidebar's **Browse Folders** tab (`[data-feature-id="library-sidebar-content-discovery"]`) can wedge on a stale selection and render `Application Error / Sorry, an error has occurred.` whose `Show details` reads **`Invalid object ID`**; the folder tree then stays empty ("No Files") and the error re-fires on every return to the Library root until dismissed. Dismiss it via the `.mstrd-MessageBox` OK button before clicking any other sidebar tab — the modal silently swallows the next sidebar click.

```text
# Subscribe is missing until the dashboard is in My Library
playwright-cli --raw eval '() => [...document.querySelectorAll("[data-feature-id^=\"share-\"]")]
  .filter(e=>e.offsetHeight>0).map(e=>e.getAttribute("data-feature-id"))'
# without Add to Library: [... , "share-download-dashboard"]        <- no share-subscribe
playwright-cli click '[data-feature-id="navbar-add-to-library-dossier"]'
# with it:               [... , "share-download-dashboard", "share-subscribe"]

# dismiss the wedged Browse Folders error (blocks the next sidebar click)
playwright-cli --raw eval '() => { const mb=document.querySelector(".mstrd-MessageBox"); if(!mb) return {none:true};
  [...mb.querySelectorAll("button, [role=button], .mstrd-Button")].find(e=>/^OK$/i.test(e.innerText.trim())).click();
  return {dismissed:true}; }'
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_EmailBursting), Library 26.08 on tec-l-1183620.
## Expand a collapsed Library sidebar before treating the subscription entry control as absent.

```text
playwright-cli click <snapshot-ref-for-button-Show-Sidebar>; playwright-cli click '[data-feature-id="library-sidebar-subscriptions"]'
```

Evidence: BCIN-8194 fresh pilot lane w2 on Library 26.08; `[data-feature-id="library-sidebar-subscriptions"]` existed at 0×0 until the accessible Show Sidebar control was activated, then measured 240×34 and was hit-testable.

## `navbar-share` toggles its menu, so gate on `share-subscribe` being visible before clicking Share

After a subscription is submitted the Share menu can still be open. A blind "click Share, then click share-subscribe" loop then alternately closes the menu and opens nothing, with no error. Same toggle trap as exports ([../consumption-view.md](../consumption-view.md) § Share menu / exports).

```bash
for _ in 1 2 3; do
  V=$(playwright-cli --raw eval '() => !!(document.querySelector("[data-feature-id=share-subscribe]")||{}).offsetParent')
  [ "$V" = "true" ] && break
  playwright-cli click '[data-feature-id="navbar-share"]'; sleep 3
done
playwright-cli click '[data-feature-id="share-subscribe"]'
```

Evidence: BCED-8036 / BCVE-11686 fix confirmation, u6btx, container 11.6.1200.0104, 2026-11-18 (dashboard "1.1 Snapshot, city, report based dashboard"; 2 of 6 scripted runs without the gate never opened the dialog).

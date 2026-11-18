**Purpose:** Snapshot as a delivery TYPE (post-migration) rather than a content format, the Create Snapshot multi-select path in Browse Folders, and the oracles that tell a plain Email subscription from a Snapshot one.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [email-notification.md](email-notification.md), [schedule-and-recipients.md](schedule-and-recipients.md), [grid-and-row-actions.md](grid-and-row-actions.md), [bursting.md](bursting.md), [rest-api.md](rest-api.md), [delivery-oracles.md](delivery-oracles.md), [entry-points.md](entry-points.md), [alerts.md](alerts.md), [localization.md](localization.md)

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

## On Library 26.08 the Email subscription's CONTENT 'Format' dropdown offers only Excel / CSV / PDF / Google Sheets - there is no Snapshot (or 'Library Snapshot') format any more, because snapshot moved out of Format and became its own delivery Type. Consequence for fixture builders: a subscription in the LEGACY pre-migration storage shape (Email delivery + snapshot content format) is structurally UNCONSTRUCTIBLE from any browser surface on this build, so any plan step that says 'create a pre-migration snapshot subscription' can only be satisfied by direct repository/API manipulation. A fixture merely NAMED for that shape is not in it - SUB_SnapshotByFormat is stored with Format=Excel and correctly displays Type=Email, which will otherwise be mis-read as the product failing to relabel a migrated subscription.

```text
# Read the Email CONTENT Format options (portalled by aria-controls, same pattern as the Type select)
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const leaf=[...d.querySelectorAll("*")].find(e=>e.children.length===0 && /^format$/i.test((e.textContent||"").trim())); const btn=leaf.parentElement.querySelector("[role=combobox],button,[aria-haspopup]"); btn.setAttribute("data-qa-fmt","1"); return (btn.innerText||"").trim(); }'
playwright-cli click '[data-qa-fmt="1"]'; sleep 4
playwright-cli --raw eval '() => { const b=document.querySelector("[data-qa-fmt=\"1\"]"); const l=document.getElementById(b.getAttribute("aria-controls")); return [...l.querySelectorAll("[role=option]")].map(o=>o.textContent.trim()+":"+o.getAttribute("aria-selected")); }'
# => ["Excel:true","CSV:false","PDF:false","Google Sheets:false"]   <-- no snapshot format

# Before calling a row a mislabelled snapshot, open it and read BOTH controls:
#   Type=Email + Format=Excel  -> genuine Email subscription, label is correct
#   Type=Snapshot              -> snapshot subscription (DELIVERY gains 'Email Notification')
```

Evidence: run 20260728T100433Z-e4466533, unit campaign_303cec68:master, Library 26.08 tec-l-1183620. Edit Subscription on SUB_SnapshotByFormat (an Email subscription on DSH_GrossRevenue): the CONTENT 'Format' control is a portalled mstrd-Select whose option list is [Excel(selected), CSV, PDF, Google Sheets] - no snapshot entry. The same dialog's grid row reads Type='Email'. Screenshots 002 and 006.

## Two structural oracles that distinguish a **plain Email** subscription from a Snapshot one, both readable from the re-opened Edit dialog. (1) `Bookmark` on dashboard content has **no "none" option** — the list is `Include current view as a bookmark` (default, selected) plus the existing `MY BOOKMARKS`; every dashboard email subscription therefore stores a bookmark, auto-named `Subscription Bookmark N`, so bookmark presence is **not** a snapshot signal. (2) A saved `Type = Email` subscription re-opens with **zero switches in the whole dialog** (`[role=switch], .ant-switch` count 0) and no `Notification` text — the `Email Notification` switch is Snapshot-only, and the disabled `Bursting` `ant-switch` seen on CREATE is **absent on EDIT**. Type options also narrow from `Email · File · FTP · Snapshot` (create) to `Email · Snapshot` (edit).

```text
# negative-control oracle for a plain-email subscription (run against the re-opened Edit dialog)
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog");
  return { type: d.querySelector(".mstrd-SubscriptionTopSettings-deliveryType [role=combobox]").textContent.trim(),
           typeOptions: [...d.querySelectorAll(".mstrd-SubscriptionTopSettings-deliveryType .mstrd-Option")].map(e=>e.textContent.trim()),
           switches: d.querySelectorAll("[role=switch], .ant-switch").length,
           notificationText: /Notification/i.test(d.textContent) }; }'
# => { type:"Email", typeOptions:["Email","Snapshot"], switches:0, notificationText:false }
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_PlainEmail), Library 26.08 on tec-l-1183620

## Open a fresh snapshot from sidebar Snapshots, not from its toast, and click the row's overlay link, not the name cell

Item context menu "Create a Snapshot" is `[data-feature-id=library-item-context-menu-create-snapshot]`. Its toast "Snapshot is ready to view. Open" disappears within seconds and the notifications panel does not keep it. Sidebar `[data-feature-id=library-sidebar-snapshots]` lists snapshots in an ag-grid (Name | Content | Status | Date Created). A click on a row's name cell times out because the overlay link `a[data-feature-id=centralized-snapshots-item-open]` (href `…?dossier.instance={"mid":…,"viewMode":"snapshot"}`) intercepts pointer events. Click the overlay. Document selectors inside a snapshot are inert ([../document-selectors.md](../document-selectors.md)).

```bash
playwright-cli click '[data-feature-id="library-item-context-menu-create-snapshot"]'
playwright-cli click '[data-feature-id="library-sidebar-snapshots"]'; sleep 8
playwright-cli click '[data-feature-id="centralized-snapshots-item-open"]'   # first row; NOT the name cell
playwright-cli --raw eval '() => (document.querySelector(".mstrd-PageNotification")||{}).innerText'
# => "Snapshot with data from <ts>. Open Document" (or "Open Dashboard")
```

Evidence: BCED-8036 / BCVE-11686 fix confirmation, u6btx, container 11.6.1200.0104, 2026-11-18 (Library sidebar Snapshots).

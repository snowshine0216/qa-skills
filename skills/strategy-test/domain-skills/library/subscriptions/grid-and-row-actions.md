**Purpose:** The Subscriptions grid — a ReactVirtualized table — and its inline row actions: scrolling it, filtering it, and the three separate ways a live row action reads as a dead button.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [email-notification.md](email-notification.md), [schedule-and-recipients.md](schedule-and-recipients.md), [bursting.md](bursting.md), [snapshot-and-create.md](snapshot-and-create.md), [rest-api.md](rest-api.md), [delivery-oracles.md](delivery-oracles.md), [entry-points.md](entry-points.md), [alerts.md](alerts.md), [localization.md](localization.md)

## The Subscriptions grid is a ReactVirtualized table, so a just-created subscription is usually NOT in the DOM: a textContent scan for its name returns 0 even though the row exists. Worse, `playwright-cli mousewheel 0 -400` over the grid does not scroll it back up (12 consecutive wheel-ups left the viewport parked in the same alphabetical region), so wheel-hunting for a row silently burns the budget. Drive the virtualized container's scrollTop directly, then re-scan. The row's inline Run Now / Edit / Unsubscribe buttons are inside the row element and need no hover.

```text
# find the virtualized container and jump it, then re-scan for the row
playwright-cli --raw eval '() => { const g=document.querySelector(".ReactVirtualized__Table__Grid"); g.scrollTop=0; return {sh:g.scrollHeight, ch:g.clientHeight}; }'
sleep 4
playwright-cli --raw eval '() => [...document.querySelectorAll("*")].filter(e=>e.children.length===0 && /DOC_Subscribable/.test(e.textContent||"")).map(e=>e.textContent.trim())'

# then tag the row and its inline action (no hover needed)
playwright-cli --raw eval '() => { const leaf=[...document.querySelectorAll("*")].filter(e=>e.children.length===0 && e.textContent.trim()==="DOC_Subscribable 07/28/2026 7:29 PM")[0]; const row=leaf.closest("[role=row]"); [...row.querySelectorAll("button,[role=button]")].find(b=>/Edit/.test(b.innerText||b.getAttribute("aria-label")||"")).setAttribute("data-qa-edit","1"); }'
playwright-cli click '[data-qa-edit="1"]'   # => .mstrd-SubscriptionDialog header 'Edit Subscription'
```

Evidence: run 20260728T100433Z-e4466533, unit DOC_Subscribable, Library 26.08 Subscriptions page on tec-l-1183620

## The Subscriptions grid's filter state PERSISTS across full page reloads and re-entry from the sidebar, and a subscription excluded by it is silently absent - the grid just renders fewer rows with no banner, no empty-state and no hint that a filter is on. A just-created subscription therefore reads exactly like 'the create silently failed'. A leftover Content=Document filter from an earlier unit hid a freshly created DASHBOARD subscription across two hard reloads (25 rows shown; 143 rows after clearing). Do NOT diagnose a missing row until you have read the filter button's aria-label, which is the only positive tell: it becomes 'Subscription Filters, N Filter Selected' and the button renders a numeric badge as its innerText. Clearing needs BOTH 'Clear All Filters' AND 'Apply' - Clear alone only resets the dialog's pending state; the grid does not refetch until Apply.

```text
# 1. tell BEFORE concluding a row is missing (aria-label carries the count; innerText is the badge)
playwright-cli --raw eval '() => [...document.querySelectorAll("button")].filter(b=>/filter/i.test(b.getAttribute("aria-label")||"")).map(b=>({aria:b.getAttribute("aria-label"), badge:(b.innerText||"").trim()}))'
# => [{aria:"Subscription Filters, 1 Filter Selected", badge:"1"}]   <-- rows are being hidden
#    [{aria:"Subscription Filters", badge:""}]                      <-- no filter, row genuinely absent

# 2. open + read which facet is active (the dialog text carries the n/total)
playwright-cli click '.mstrd-LibraryFilterContainer-button'; sleep 5
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=dialog]")].filter(e=>/Clear All Filters/.test(e.innerText||"")).map(e=>e.innerText.trim())'
# => "Filters\nContent (1/4)\nDocument\nType\nApply\nClear All Filters"

# 3. Clear THEN Apply - both are required
playwright-cli --raw eval '() => { const d=[...document.querySelectorAll("[role=dialog]")].find(e=>/Clear All Filters/.test(e.innerText||"")); [...d.querySelectorAll("button")].find(x=>x.innerText.trim()==="Clear All Filters").setAttribute("data-qa-clear","1"); }'
playwright-cli click '[data-qa-clearfilters="1"]'; sleep 5
playwright-cli --raw eval '() => { const d=[...document.querySelectorAll("[role=dialog]")].find(e=>/Clear All Filters/.test(e.innerText||"")); [...d.querySelectorAll("button")].find(x=>x.innerText.trim()==="Apply").setAttribute("data-qa-apply","1"); }'
playwright-cli click '[data-qa-apply="1"]'; sleep 10
# oracle that it worked: the virtualized grid's scrollHeight jumps (1402 -> 8026)
playwright-cli --raw eval '() => { const g=document.querySelector(".ReactVirtualized__Table__Grid"); return {sh:g.scrollHeight, ch:g.clientHeight}; }'
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_MigratedSnapshot, Library 26.08 tec-l-1183620; screenshots 008/009

## The Subscriptions grid Unsubscribe action does NOT open a modal - it swaps the row's trailing cells for an INLINE 'Unsubscribe?  Yes / No' confirmation rendered inside the same [role=row], so every [role=dialog] / .mstrd-Dialog / .mstrd-MessageBox probe returns zero and the delete silently reads as a dead button. The Yes control is a .mstrd-ConfirmationDialog-button (the class says dialog, the DOM position does not) and must be found by scoping the search to the row element. Do not conclude the Unsubscribe button is broken, and do not re-click it - a second click re-renders the row and can dismiss the pending confirmation.

```text
# WRONG - returns [] even though the confirmation IS on screen
# playwright-cli --raw eval '() => [...document.querySelectorAll("[role=dialog],.mstrd-Dialog,.mstrd-MessageBox")].filter(e=>e.offsetParent).map(e=>e.innerText)'

# RIGHT - the confirmation lives inside the row; scope to the row and tag Yes
playwright-cli --raw eval '() => { const r=[...document.querySelectorAll(".ReactVirtualized__Table__row")].find(x=>/<SUB_NAME>/.test(x.innerText)); [...r.querySelectorAll("button,[role=button]")].find(b=>b.getAttribute("aria-label")==="Unsubscribe").click(); }'
sleep 6
playwright-cli --raw eval '() => { const r=[...document.querySelectorAll(".ReactVirtualized__Table__row")].find(x=>/<SUB_NAME>/.test(x.innerText)); const y=[...r.querySelectorAll("*")].find(e=>e.children.length===0 && e.textContent.trim()==="Yes"); (y.closest("button,[role=button]")||y).setAttribute("data-qa-yes","1"); }'
playwright-cli click '[data-qa-yes="1"]'   # => row count drops by 1
# Yes carries class 'mstrd-Button ... mstrd-ConfirmationDialog-button' but is NOT in a dialog.
```

Evidence: run 20260728T100433Z-e4466533, unit campaign_303cec68:master, Library 26.08 tec-l-1183620 lane qa-an earlier run-w1. A JS .click() and a real playwright-cli click on the row's aria-label='Unsubscribe' button both left the row present after 8s and a [role=dialog]/.mstrd-Dialog/.mstrd-MessageBox scan returned [] twice, which reads exactly like 'the button is wired to nothing'. A screenshot showed the confirmation was already open INSIDE the row. Clicking the tagged Yes button dropped the grid from 12 rows to 11. Screenshot 007-unsubscribe-attempt-state.png

## A stale ant-design tooltip from a previous hover stays pinned over the Subscriptions grid's inline Run Now / Edit / Unsubscribe buttons and silently eats every real click on them - playwright-cli only reports 'retrying click action', which reads as 'the button is not ready' rather than 'something is covering it'. Moving the pointer elsewhere does not clear it. Gate on elementFromPoint before blaming the button, then hide .ant-tooltip and use a JS .click() (these are plain React buttons, so a synthetic click is honoured - no trusted-event requirement like mstrmojo).

```text
# TELL: the click target is covered, not unready
playwright-cli --raw eval '() => { const b=document.querySelector("[data-qa-edit=\"1\"]"); const r=b.getBoundingClientRect(); const top=document.elementFromPoint(Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)); return {hitOk:b===top||b.contains(top), topCls: top&&top.className}; }'
# => {hitOk:false, topCls:"ant-tooltip-inner"}    <-- stale tooltip, NOT a dead button

# FIX: hide the tooltip layer and dispatch a synthetic click in the same eval
playwright-cli --raw eval '() => { document.querySelectorAll(".ant-tooltip").forEach(t=>t.style.display="none"); const r=[...document.querySelectorAll(".ReactVirtualized__Table__row")].find(x=>/<SUB_NAME>/.test(x.innerText)); [...r.querySelectorAll("button,[role=button]")].find(b=>b.getAttribute("aria-label")==="Edit").click(); }'
sleep 10   # => .mstrd-SubscriptionDialog, header 'Edit Subscription'
```

Evidence: run 20260728T100433Z-e4466533, unit campaign_303cec68:master, Library 26.08 tec-l-1183620. After cancelling one Edit Subscription dialog, three consecutive attempts to open Edit on another row failed: `playwright-cli click` printed 'retrying click action / waiting 500ms' and the dialog never appeared. An elementFromPoint probe at the button centre returned class 'ant-tooltip-inner'. `playwright-cli mousemove` to a far point did NOT retract the tooltip. Hiding .ant-tooltip and firing a JS .click() opened the dialog immediately (header 'Edit Subscription').

## A synthetic JS .click() on an inline row action button in the Subscriptions ReactVirtualized grid does not actuate when the row is DOM-present but outside the visible viewport rect - scroll the row's rect.y into [0, window.innerHeight] first, then use a real playwright-cli click (not eval .click()) on a tagged selector.

```text
const r=[...document.querySelectorAll('.ReactVirtualized__Table__row')].find(x=>/NAME/.test(x.innerText)); const rect=r.getBoundingClientRect(); if(rect.y<0||rect.y>window.innerHeight){/* adjust grid.scrollTop and retry */}
```

Evidence: A JS `.click()` dispatched via --raw eval on a virtualized Subscriptions grid row's Unsubscribe button (after hiding .ant-tooltip) silently no-opped THREE consecutive times when the target row was rendered outside the actual viewport (row.getBoundingClientRect().y=1082 with window.innerHeight=1050) even though the row existed in the DOM and the eval call reported clicked:true. Re-reading the row text after each attempt showed the unchanged 5-field row (no 'Unsubscribe?' confirmation). Only after scrolling the '.ReactVirtualized__Table__Grid' container so the row's rect.y fell inside [0, innerHeight] (tagging the button with a data attribute and using a REAL `playwright-cli click` selector, not a synthetic .click()) did the row swap to the inline 'Unsubscribe?/Yes/No' confirmation on the first attempt.

## A transient .mstrd-LibraryViewCurtain--transparent overlay can persist visible after closing the Subscription Filters dialog via Escape and blocks the next grid row action; hide it and JS-click through, same recovery pattern as the already-documented stale ant-tooltip trap.

```text
playwright-cli --raw eval '() => { document.querySelectorAll(".mstrd-LibraryViewCurtain").forEach(c=>c.style.display="none"); document.querySelectorAll(".ant-tooltip").forEach(t=>t.style.display="none"); document.querySelector("[data-qa-edit=\"1\"]").click(); }'
```

Evidence: After closing the Subscription Filters dialog with Escape, a full-viewport .mstrd-LibraryViewCurtain.mstrd-LibraryViewCurtain--transparent element remained in the DOM with visible size (1680x1050) and intercepted a Playwright click on a row's inline Edit button, producing 10x 'element is not visible, enabled and stable' / 'intercepts pointer events' retries with the dialog never opening. Hiding the curtain (style.display='none') and firing a JS .click() on the tagged Edit button opened the Edit Subscription dialog immediately; the curtain node itself reverted to display:none/0x0 size afterward with no further effect.

## CORRECTION to `subscriptions.md` ("The action buttons live in the last gridcell and are visible without hover; hover only adds visual highlight, not new buttons"). In Library 26.08 the row actions are **`div[role="button"]` with class `mstrd-CheckMarkButton`, NOT `<button>`**, and they are **absent from the DOM entirely until the row is hovered**. A `button[aria-label='Edit']` locator therefore fails with `does not match any elements`, and a plain `playwright-cli click` cannot recover because the locator is resolved before its auto-hover. Hover the row in one call, then click the `[role=button]` selector in the next.

```text
playwright-cli hover "[role=row]:has-text('SUB_SnapshotByFormat')"
playwright-cli click  "[role=row]:has-text('SUB_SnapshotByFormat') [role=button][aria-label='Edit']"
# aria-labels present after hover: Run Now | Edit | Unsubscribe
# WRONG (never matches): "[role=row]:has-text('…') button[aria-label='Edit']"
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_SnapshotByFormat), Library 26.08 on tec-l-1183620

## CORRECTION to `subscriptions.md` ("Next Delivery — formatted date OR `N/A` (alerts and Personal Views are `N/A`)"). A freshly created Alert subscription renders a **real timestamp**, not `N/A`: the SUB_Alert row read `SUB_Alert | DSH_GrossRevenue | Alert | All the Time | 07/25/2026 4:00 PM`. The `All the Time` schedule (the alert default, distinct from the `Books Closed` / `First of Month` schedules offered to email subscriptions) resolves to the next evaluation slot. Do not use `Next Delivery === "N/A"` as an alert oracle — use the `Type` cell (`Alert`) or the Edit dialog's `.mstrd-SubscriptionEditDialog-main--isAlert` class. Separately, the alert `Send Through` list is **Email · Mobile Notification** (2 entries), not the 4-entry `Email · File · FTP · Snapshot` list of the Create Subscription dialog — so an alert's channel and a subscription's Type are different controls with different domains.

Evidence: BCIN-8194 Stage-5 object creation (SUB_Alert), Library 26.08 on tec-l-1183620

## The Subscriptions grid's **Content cell carries the content type as a UI-readable `role="img"` + `aria-label`**, so `ContentType` is verifiable **without any REST call** — the sibling findings that reach for `GET /api/subscriptions` just to read `contents[0].type` are unnecessary. The markup is `<span class="mstrd-SubscriptionListContainer-<kind> icon-filter_<k>" role="img" aria-label="<Kind>">` immediately followed by `<span class="mstrd-SubscriptionListContainer-contentName">`. Observed `mstrd-SubscriptionListContainer-document` / `icon-filter_doc` / `aria-label="Document"` for a document, and the record confirmed `contents[0].type === "document"`. The kind is **not** in the cell's text, so a `textContent`-only grid read (the recipe already in `subscriptions.md`) silently loses it.

```text
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=row]")]
  .filter(e=>e.offsetHeight>0 && /SUB_/.test(e.textContent))
  .map(r => { const c=[...r.querySelectorAll("[role=gridcell]")]; const ic=c[1].querySelector("[role=img]");
    return { name:c[0].textContent.trim(), content:c[1].textContent.trim(),
             contentType: ic && ic.getAttribute("aria-label"), iconCls: ic && String(ic.className) }; })'
# => { name:"SUB_DocumentContent", content:"DOC_MultiDataset", contentType:"Document",
#      iconCls:"mstrd-SubscriptionListContainer-document icon-filter_doc" }
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_DocumentContent), Library 26.08 on tec-l-1183620

## In Library's My Subscriptions grid, non-owner recipients get ONLY the `Unsubscribe` action — `Edit` (and `Run Now`) is structurally absent for any subscription the current user did not create, regardless of the user's privilege level. Added `qa8194-noemail` as a second recipient to the admin-owned `SUB_SnapshotByFormat` (via ai-admin-1's Edit dialog > Add Recipients > Save), then reloaded `qa8194-noemail`'s My Subscriptions grid: a DOM scan of that row's `button,[role=button]` elements found exactly one control, `aria-label="Unsubscribe"` — zero Edit, zero Run Now. The SAME row viewed by the owner (ai-admin-1) shows `Run Now | Edit | Unsubscribe`. There is no in-product path (Share menu, Browse Folders context menu, My Subscriptions filters) for a non-owner to reach an existing subscription's Edit dialog — only the OWNER (creator) can. Consequence for fixture design: any scenario that asks a secondary/restricted user to "open an existing [someone-else's] subscription in edit mode" cannot be satisfied by adding that user as a recipient after the fact — the fixture must be CREATED by that user (so they are the owner) if the test needs them to reach Edit mode. Separately: creating a Type=Snapshot subscription as a user who lacks the "Subscribe to Email" privilege (`qa8194-noemail`) still resolves server-side to `delivery.mode="EMAIL"` + `delivery.email.sendContentAs="library_snapshot"` (the same migrated shape as admin-authored fixtures) but with `delivery.email.notSendEmail=true` added, and the Edit dialog's DELIVERY section renders **zero** Email Notification / switch controls for that owner (confirmed via a DOM-wide scan: `switchCount:0, hasEmailNotifText:false`) — i.e. for a privilege-restricted owner the control is entirely un-rendered, not merely a disabled/forced-off checkbox. Cancelling that dialog (and separately, cancelling an ADMIN's dialog where the switch DOES render checked/ON) both leave `delivery.notificationEnabled` and `dateModified` on the stored record byte-identical to pre-open values — Cancel never persists any UI-displayed toggle state, confirmed via authenticated `GET /api/subscriptions/{id}` (cookie-bound, no token needed) before and after.

```text
# Non-owner recipient row -> only Unsubscribe, no Edit
playwright-cli --raw eval '() => { const rows = [...document.querySelectorAll("[role=row]")].filter(r=>/SUB_SnapshotByFormat/.test(r.textContent)); return rows.map(r=>({buttons:[...r.querySelectorAll("button,[role=button]")].map(b=>b.getAttribute("aria-label"))})); }'
# => [{ buttons: ["Unsubscribe"] }]   -- as viewed by a recipient who is NOT the owner

# Owner-created Type=Snapshot subscription (privilege-restricted user) -> zero notification controls
playwright-cli --raw eval '() => { const dlg = document.querySelector(".mstrd-SubscriptionDialog"); return { switchCount: dlg.querySelectorAll("[role=switch]").length, hasEmailNotifText: /Email Notification/i.test(dlg.textContent) }; }'
# => { switchCount: 0, hasEmailNotifText: false }

# Cancel-invariant oracle: compare dateModified/notificationEnabled before vs after Cancel
playwright-cli goto ".../api/subscriptions/<id>?projectId=<P>&_=<cachebust>"
playwright-cli --raw eval '() => document.body.innerText'   # read delivery.notificationEnabled + dateModified, before AND after the Cancel click
```

Evidence: BCIN-8194 scenario campaign_1aac90bd:master (check_22bf0f67 / check_522af251), Library 26.08 on tec-l-1183620, subscription SUB_SnapshotByFormat (id D35829F77046FEB6837DA69403A2D958)

## The Subscriptions grid's hover-revealed **Run Now** button needs the SAME two-click pattern documented elsewhere for hover-only kebabs: the first click after a fresh `snapshot` only reveals the tooltip ("Run Now") without firing the action — the ref captured from the pre-hover snapshot is stale. A second click using a **freshly re-snapshotted ref** (post-hover DOM re-renders the button with a new `aria-ref`) reliably fires it. Confirmed via Mailpit before/after counts: the first click produced no Mailpit delta, the second (fresh-ref) click produced the expected new message every time across 3 separate Run Now invocations in this run. Also confirmed the negative case: clicking Run Now on a subscription with Email Notification OFF still silently succeeds (no visible toast/confirmation either way — this UI never shows a "snapshot generated" toast) but produces zero new Mailpit messages, so the only reliable oracle for "did Run Now actually fire" is an external side effect (Mailpit delta), not any in-app toast/notification.

```text
playwright-cli snapshot   # capture Run Now ref e.g. e229
playwright-cli click e229 # often only shows the tooltip, no action fires
playwright-cli snapshot   # re-snapshot -- ref usually changes (e.g. e229 -> e385)
playwright-cli click e385 # THIS click fires the action; verify via Mailpit delta, not any in-app toast
```

Evidence: BCIN-8194 scenario campaign_9d8b153a:master (check_63b76029/check_681a400a/check_3ce02ce9), Library 26.08 on tec-l-1183620

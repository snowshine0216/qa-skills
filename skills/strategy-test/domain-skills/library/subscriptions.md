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
## The Library Create Subscription dialog's delivery Type control is [data-feature-id=library-subscription-type-select] (role=combobox, aria-haspopup=listbox) with the chevron as a child span.icon-menu-arrow; it lives in .mstrd-SubscriptionTopSettings-deliveryType, NOT inside .mstrd-Dialog-header (the header only holds the title 'Create Subscription'). Its options are rendered in a PORTAL keyed by the button's aria-controls id (e.g. mstrd-Select-dropdown94), not inside the .mstrd-DropDown container - so a `.closest('.mstrd-DropDown')` scan returns []. The option nodes also have element children, so the common `e.children.length===0` leaf-text filter returns [] as well; query [role=option] under the aria-controls element instead. Options for a dashboard: Email, File, FTP, Snapshot. Selecting Snapshot re-renders the form: the Format/Range/Contents/Filter/File-Name block disappears and the DELIVERY section gains an 'Email Notification' control.

```text
# Read the delivery Type options (portal + non-leaf option nodes)
playwright-cli click '[data-feature-id="library-subscription-type-select"]'
playwright-cli --raw eval '() => {
  const btn = document.querySelector("[data-feature-id=library-subscription-type-select]");
  const list = document.getElementById(btn.getAttribute("aria-controls"));   // PORTAL - not a descendant of .mstrd-DropDown
  const opts = [...list.querySelectorAll("[role=option]")].map(e => ({txt:(e.textContent||"").trim(), selected:e.getAttribute("aria-selected")}));
  return { chevron: !!btn.querySelector("span.icon-menu-arrow"), opts };
}'
# => chevron:true, opts: Email(true) / File / FTP / Snapshot

# WRONG - both return [] :
#   btn.closest(".mstrd-DropDown").querySelectorAll("[role=option]")      // options are portalled out
#   [...list.querySelectorAll("*")].filter(e=>e.children.length===0)      // option nodes are NOT leaves

# Switch to Snapshot; DELIVERY then exposes 'Email Notification'
playwright-cli --raw eval '() => { const b=document.querySelector("[data-feature-id=library-subscription-type-select]"); const l=document.getElementById(b.getAttribute("aria-controls")); [...l.querySelectorAll("[role=option]")].find(o=>o.textContent.trim()==="Snapshot").click(); }'
```

Evidence: an earlier run run 20260728T100433Z-e4466533, unit DSH_SnapshotCapable, Library 26.07 on tec-l-1183620; screenshots 007/008/009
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
## For DOCUMENT content the Library subscription editor behaves unlike report/dashboard content in three ways that each look like a bug if you assume the report contract. (1) There is NO Add-to-Library gate: 'Subscribe to Document' is in the Share menu on the very first open of a freshly saved RWD document, and no navbar-add-to-library-* button exists at all. (2) The delivery Type control defaults to 'Snapshot' with no dropdown interaction and is DISABLED - aria-disabled=true, class mstrd-DropDownButton--disabled, parent mstrd-Select--disabled - in BOTH 'Create Subscription' and 'Edit Subscription'; a click leaves aria-expanded='false'. (3) Its portalled option list holds only 2 options (Email, Snapshot) versus a dashboard's 4 (Email, File, FTP, Snapshot). Do not read a disabled Type control as a broken dialog.

```text
# Share menu on a document - no add-to-library gate
playwright-cli click '[data-feature-id="navbar-share"]'; sleep 4
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrd-DropdownMenu-main li")].map(e=>e.innerText.trim())'
# => [Share Document, Manage Access, Export to Excel, Export to PDF, Subscribe to Document]

# read the Type control state (works for both Create and Edit Subscription)
playwright-cli --raw eval '() => { const b=document.querySelector("[data-feature-id=library-subscription-type-select]"); const l=document.getElementById(b.getAttribute("aria-controls")); return { header: document.querySelector(".mstrd-SubscriptionDialog .mstrd-Dialog-header").innerText.trim(), label:(b.innerText||"").trim(), ariaDisabled:b.getAttribute("aria-disabled"), cls:b.className, opts:[...l.querySelectorAll("[role=option]")].map(o=>o.textContent.trim()) }; }'
# document => header 'Create Subscription'|'Edit Subscription', label 'Snapshot', ariaDisabled 'true',
#             cls '... mstrd-DropDownButton--disabled ...', opts ['Email','Snapshot']
```

Evidence: run 20260728T100433Z-e4466533, unit DOC_Subscribable, document 3C5825571B40942EDF5E1CA344B12CBE, Library 26.08 tec-l-1183620; screenshots 016/018/023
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
## Subscribe stays DISABLED until a Schedule is picked, and the Schedule control is the single hardest widget in the subscription dialog to actuate. Its input[role=combobox].mstrd-CapsuleComboBox-input has a 0x0 bounding rect, so `playwright-cli click` on the input reports success but actuates nothing - aria-expanded stays 'false' and no list appears; two consecutive clicks looked identical. Click the .mstrd-CapsuleComboBox-host ancestor (299x30) instead. The input also advertises aria-haspopup='dialog' but carries NO aria-controls/aria-owns, so the portal-by-aria-controls trick used for the Type dropdown does not apply here; the options land in .mstrd-ScheduleComboBox-list. Finally, a generic visible-[role=option] scan on a Library DASHBOARD page is worthless: it returns the dashboard's own mstrmojo selector elements (Atlanta, San Diego, ...) plus the still-mounted Type options (Email/File/FTP/Snapshot) - always scope to .mstrd-ScheduleComboBox-list.

```text
# WRONG - the combobox input is 0x0; click succeeds, nothing opens (aria-expanded stays "false")
# playwright-cli click 'input.mstrd-CapsuleComboBox-input'
playwright-cli --raw eval '() => { const i=document.querySelector("input.mstrd-CapsuleComboBox-input"); const r=i.getBoundingClientRect(); return {w:r.width,h:r.height,expanded:i.getAttribute("aria-expanded"),haspopup:i.getAttribute("aria-haspopup"),controls:i.getAttribute("aria-controls")}; }'
# => {w:0,h:0,expanded:"false",haspopup:"dialog",controls:null}

# RIGHT - click the host ancestor, then scope the option scan to the schedule list
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const leaf=[...d.querySelectorAll("*")].find(e=>e.children.length===0 && e.textContent.trim()==="Schedule"); const inp=leaf.closest(".mstrd-SubscriptionForm-area").querySelector("input[role=combobox]"); inp.closest(".mstrd-CapsuleComboBox-host").setAttribute("data-qa-schedhost","1"); }'
playwright-cli click '[data-qa-schedhost="1"]'; sleep 4
playwright-cli --raw eval '() => [...document.querySelector(".mstrd-ScheduleComboBox-list").querySelectorAll("*")].filter(e=>e.children.length===0).map(e=>e.textContent.trim())'
# => [All the Time, At Close of Business (Weekday), Daily, every 5min, First of Month]

# pick one (tag the leaf's clickable ancestor, then click the tag)
playwright-cli --raw eval '() => { const l=document.querySelector(".mstrd-ScheduleComboBox-list"); const t=[...l.querySelectorAll("*")].find(e=>e.children.length===0 && e.textContent.trim()==="First of Month"); (t.closest("li,[role=option],div")||t).setAttribute("data-qa-schedopt","1"); }'
playwright-cli click '[data-qa-schedopt="1"]'; sleep 4
# Subscribe only now becomes enabled:
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrd-SubscriptionDialog button")].find(b=>b.innerText.trim()==="Subscribe").disabled'   # => false

# NOTE: the schedule list stays open over the form; `playwright-cli press Escape` closes
# the LIST ONLY and does NOT close the .mstrd-SubscriptionDialog behind it.
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_MigratedSnapshot, dashboard 8B00C5A16F49008BAFFC13B917D0E1AC, Library 26.08 tec-l-1183620; screenshots 005/006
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
## For DASHBOARD content, switching the subscription Type to Snapshot makes the DELIVERY section render an 'Email Notification' control that is already ON by default - aria-checked='true', class 'ant-switch ant-switch-checked'. An agent asked to produce a Snapshot subscription 'with Email Notification enabled' must therefore READ the switch, not blind-click it: a reflexive click TOGGLES IT OFF and silently produces the opposite fixture. The switch is an ant-design button[role=switch] (not a mstrd-Checkbox, and it has no data-feature-id or aria-label), reachable only by walking up from its text label inside .mstrd-SubscriptionForm-field--reversed. The same field map holds in the Edit Subscription dialog, so it doubles as the post-save verification oracle. Note the label leaf and the switch are SIBLINGS under the --reversed field wrapper, which is why label.closest(...).querySelector works but a nextElementSibling hop does not.

```text
# read-then-set (never blind-click: default for Snapshot+dashboard is already ON)
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const leaf=[...d.querySelectorAll("*")].find(e=>e.children.length===0 && e.textContent.trim()==="Email Notification"); const sw=leaf.parentElement.querySelector("button[role=switch]"); return {fieldCls:leaf.parentElement.className, checked:sw.getAttribute("aria-checked"), cls:sw.className}; }'
# => {fieldCls:"mstrd-SubscriptionForm-field mstrd-SubscriptionForm-field--reversed",
#     checked:"true", cls:"ant-switch ant-switch-checked"}

# only toggle when the observed state differs from the state you want:
playwright-cli --raw eval '() => { const want=true; const d=document.querySelector(".mstrd-SubscriptionDialog"); const leaf=[...d.querySelectorAll("*")].find(e=>e.children.length===0 && e.textContent.trim()==="Email Notification"); const sw=leaf.parentElement.querySelector("button[role=switch]"); const is=sw.getAttribute("aria-checked")==="true"; if(is!==want) sw.click(); return {was:is, now:sw.getAttribute("aria-checked")}; }'

# the SAME probe is the post-save oracle - it works verbatim in 'Edit Subscription'
# (header .mstrd-Dialog-header reads 'Edit Subscription'; footer is Cancel | Unsubscribe | Save)
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_MigratedSnapshot, dashboard 8B00C5A16F49008BAFFC13B917D0E1AC, Library 26.08 tec-l-1183620; screenshots 004/011
## The Bursting control in the Library subscription dialog's RECIPIENTS section is asymmetric across dialog mode AND content kind, so 'enable bursting on an existing email subscription' is not reachable at all for dashboard content. For a DASHBOARD, 'Create Subscription' RENDERS Bursting but hard-disables it (button[role=switch] with disabled, class 'ant-switch ant-switch-disabled', aria-checked='false', wrapper class 'mstrd-SubscriptionForm-field--disabled'); Playwright refuses the click with 'element is not enabled', so the switch cannot be forced. Re-opening the SAME subscription in 'Edit Subscription' removes the control entirely - zero nodes matching /Burst/i in the dialog and zero button[role=switch] anywhere in it - so a value that could only be set at create time has no edit-mode affordance at all. For a REPORT, Bursting is absent from 'Create Subscription' too, even though the tooltip names reports first. The gate text is 'This option is available only if the report, document, or dashboard includes an email attribute on the page-by or group-by', so a content object without such an attribute yields the disabled (dashboard) or absent (report) control - do not read either state as a broken dialog or a failed create.

```text
# CREATE + dashboard => rendered but hard-disabled. The label is a <label> whose FIRST CHILD
# is a text node plus a nested .mstrd-InfoIcon div, so the usual children.length===0 leaf scan
# MISSES it. Match on the label's first text node instead.
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const lbl=[...d.querySelectorAll("label")].find(e=>e.firstChild && e.firstChild.nodeType===3 && e.firstChild.textContent.trim()==="Bursting"); if(!lbl) return {bursting:false}; const sw=lbl.parentElement.querySelector("button[role=switch]"); return {bursting:true, disabled:sw.disabled, checked:sw.getAttribute("aria-checked"), cls:sw.className, fieldCls:lbl.parentElement.className}; }'
# dashboard CREATE => {bursting:true, disabled:true, checked:"false",
#                      cls:"ant-switch ant-switch-disabled",
#                      fieldCls:"... mstrd-SubscriptionForm-field--reversed mstrd-SubscriptionForm-field--disabled"}
# dashboard EDIT   => {bursting:false}
# report   CREATE  => {bursting:false}

# A real click is refused - this is a hard gate, not a flaky no-op:
#   playwright-cli click '[data-qa-burst="1"]'
#   => "element is not enabled" / "retrying click action", aria-checked stays "false"

# Positive oracle that Bursting is truly gone (not just scrolled out of view):
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); return {burstNodes:[...d.querySelectorAll("*")].filter(e=>/Burst/i.test(e.textContent||"")).length, switches:d.querySelectorAll("button[role=switch]").length}; }'
# Edit Subscription on a dashboard Email sub => {burstNodes:0, switches:0}
```

Evidence: Library 26.08 on the shared lab host, project MicroStrategy Tutorial, dashboard fixture DSH_SnapshotCapable and report fixture RPT_Subscribable. Create Subscription (dashboard, Type=Email): Bursting label greyed with a greyed toggle; probe returned disabled:true, aria-checked 'false', cls 'ant-switch ant-switch-disabled'; a playwright-cli click on the tagged switch printed 'element is not enabled' and left aria-checked 'false'. After Subscribe, the same subscription re-opened via the Subscriptions grid Edit action showed header 'Edit Subscription' with RECIPIENTS reading exactly 'Deliver | To | mstr1 | Allow recipients to unsubscribe | Send preview now to all recipients' and burstNodes 0 / switches 0, both before and after Save and again after a full page reload. Create Subscription on RPT_Subscribable (Type=Email, dialog fully rendered incl. Page-By options) also returned burstNodes 0 / switches 0. Screenshots 004-bursting-disabled-create.png, 008-edit-recipients-no-bursting.png, 010-report-create-sub-no-bursting.png, 012-postsave-edit-no-bursting.png.
## The subscription dialog's three section headers read CONTENT / RECIPIENTS / DELIVERY in innerText but their textContent is 'Content' / 'Recipients' / 'Delivery' - the capitals come from CSS text-transform:uppercase. Every scan copied out of an innerText dump (which is how these sections get quoted in notes) therefore matches ZERO nodes when written as a textContent equality test, and the failure is silent: the probe returns null/false and reads as 'the section is missing from this dialog', which is exactly the wrong conclusion when you are checking whether a control was dropped from a section. Match section headers case-insensitively. The same dialog has a second leaf-scan trap: field labels such as Bursting are <label> elements carrying a nested .mstrd-InfoIcon div, so children.length===0 is false for them and the common leaf-text filter skips them too.

```text
# WRONG - innerText says RECIPIENTS, textContent says Recipients; returns undefined
# [...d.querySelectorAll("*")].find(e => e.children.length===0 && e.textContent.trim()==="RECIPIENTS")

# RIGHT - case-insensitive, and confirm the transform when in doubt
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const el=[...d.querySelectorAll("*")].find(e=>e.children.length===0 && /^recipients$/i.test((e.textContent||"").trim())); const area=el.closest(".mstrd-SubscriptionForm-area"); return {domText:el.textContent.trim(), transform:getComputedStyle(el).textTransform, areaTxt:area.innerText.replace(/\s*\n\s*/g,"|"), switches:area.querySelectorAll("button[role=switch]").length}; }'
# => {domText:"Recipients", transform:"uppercase",
#     areaTxt:"RECIPIENTS|Deliver|To|<user>|Allow recipients to unsubscribe|Send preview now to all recipients", switches:0}

# Field labels are NOT leaves - they wrap an info-icon div. Match the label's first TEXT NODE:
# [...d.querySelectorAll("label")].find(e=>e.firstChild && e.firstChild.nodeType===3 && e.firstChild.textContent.trim()==="Bursting")

# Section-scoped text is also a robust fallback that needs no leaf hunt at all:
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); return (d.innerText.match(/RECIPIENTS[\s\S]*?(?=DELIVERY)/)||[""])[0].replace(/\s*\n\s*/g,"|"); }'
```

Evidence: Library 26.08 on the shared lab host, Edit Subscription dialog for a dashboard Email subscription. A textContent equality probe for 'RECIPIENTS' returned {ok:false} on two consecutive attempts and a scrollIntoView based on it silently did nothing; the case-insensitive probe on the identical DOM returned domText 'Recipients' with computed textTransform 'uppercase' and correctly scoped the section. The same run's leaf scan for the 'Bursting' label returned {found:false} until it was rewritten to match the label's first text node, because that label contains a nested .mstrd-InfoIcon div. Screenshot 008-edit-recipients-no-bursting.png.
## For DASHBOARD content the subscription Type option list NARROWS between Create and Edit: 'Create Subscription' offers 4 options (Email, File, FTP, Snapshot) but re-opening the SAME subscription as 'Edit Subscription' offers only 2 (Email, Snapshot). The control itself stays ENABLED in edit mode (aria-disabled='false', class 'mstrd-DropDownButton mstrd-Select-selected', no --disabled modifier), so an Email->Snapshot switch IS reachable post-create - do not generalise the DOCUMENT rule (Type hard-disabled in both modes) to dashboards. The trap is the reverse assumption too: an agent that caches the 4 create-mode options and later asserts File/FTP are still selectable in edit mode will report a false product gap. Always re-read the portalled list in the mode you are actually in, and open the dropdown first - the portal list is populated on mount, so read it with aria-expanded='true' to be certain.

```text
# EDIT mode, dashboard content: enabled control but only 2 options
playwright-cli click '[data-feature-id="library-subscription-type-select"]'; sleep 4
playwright-cli --raw eval '() => { const b=document.querySelector("[data-feature-id=library-subscription-type-select]"); const l=document.getElementById(b.getAttribute("aria-controls")); return {expanded:b.getAttribute("aria-expanded"), ariaDisabled:b.getAttribute("aria-disabled"), cls:b.className, opts:[...l.querySelectorAll("[role=option]")].map(o=>({t:o.textContent.trim(), sel:o.getAttribute("aria-selected")}))}; }'
# dashboard EDIT   => expanded:"true", ariaDisabled:"false", cls:"mstrd-DropDownButton mstrd-Select-selected",
#                     opts:[{t:"Email",sel:"true"},{t:"Snapshot",sel:"false"}]        <-- 2 options
# dashboard CREATE => opts: Email(true) / File / FTP / Snapshot                          <-- 4 options
# document  BOTH   => ariaDisabled:"true", opts:[Email, Snapshot]

# Escape closes the TYPE dropdown only and leaves .mstrd-SubscriptionDialog open,
# so it is safe for a read-only probe; footer is Cancel | Unsubscribe | Save.
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_EmailOnDashboard, dashboard DSH_SnapshotCapable 8B00C5A16F49008BAFFC13B917D0E1AC, Library 26.08 tec-l-1183620; screenshots 002/006/007
## Switching Email Notification OFF on a Snapshot subscription does not just flip a flag - it COLLAPSES two sibling fields out of the DELIVERY section. With the switch ON, DELIVERY reads 'Email Notification|Email Subject|<admin subject text>|Your Latest Updates on {&ContentName}|Schedule|...|Note|Date: {&Date}|...'; with it OFF the entire Email Subject block and the Note/macro-reference block are unmounted and DELIVERY collapses to 'Email Notification|Schedule|Use recipients time zones'. An agent that snapshots the field list while the switch is OFF and then asserts 'Email Subject is missing from the Snapshot dialog' will file a false product gap - the field is conditional on the toggle, not absent from the build. The collapse is also a useful SECONDARY oracle for the suppression state that needs no aria-checked read: absence of an 'Email Subject' leaf inside .mstrd-SubscriptionDialog means notification is off. The same conditional rendering holds in Edit Subscription, so a reopened suppressed subscription legitimately shows a 3-item DELIVERY section.

```text
# DELIVERY section contents are CONDITIONAL on the Email Notification switch.
# Read the whole section rather than asserting on one field's presence:
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const leaf=[...d.querySelectorAll("*")].find(e=>e.children.length===0 && e.textContent.trim()==="Email Notification"); const sw=leaf.parentElement.querySelector("button[role=switch]"); return { checked: sw.getAttribute("aria-checked"), delivery: (d.innerText.match(/DELIVERY[\s\S]*$/)||[""])[0].replace(/\s*\n\s*/g,"|"), hasEmailSubject: [...d.querySelectorAll("*")].some(e=>e.children.length===0 && e.textContent.trim()==="Email Subject") }; }'
# switch ON  => checked:"true",  hasEmailSubject:true,
#               delivery: DELIVERY|Email Notification|Email Subject|...|Schedule|...|Note|Date: {&Date}|...
# switch OFF => checked:"false", hasEmailSubject:false,
#               delivery: DELIVERY|Email Notification|Schedule|First of Month|Use recipients' time zones
#
# So do NOT conclude UI_CONTROL_ABSENT for Email Subject without first reading the switch.
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_SnapshotNotificationSuppressed, dashboard DSH_SnapshotCapable 8B00C5A16F49008BAFFC13B917D0E1AC, Library 26.08 tec-l-1183620; screenshots 002/005
## An FTP (and by symmetry File) subscription cannot be completed down the default path on a stock lab env, and the dead end LOOKS like a broken picker rather than a missing prerequisite. Selecting Type=FTP renders a LOCATION section whose 'FTP locations from' RADIO GROUP ([data-feature-id=library-subscription-ftp-locations-from-select]) defaults to 'Users', and the Users recipient CapsuleComboBox resolves ZERO candidates for every query - 'mstr1' and even a bare 'a' both return the message node 'No User found' - because the candidate set is users who own an FTP address, not all users. The escape hatch is the sibling radio [data-feature-id=library-subscription-ftp-locations-from-subfolder-option]: clicking it swaps the Users picker for a 'Subscription Device' dropdown [data-feature-id=library-subscription-ftp-device-select] (single option 'FTP location', NOT preselected - its label starts empty) plus an optional macro-aware Sub-folder field, and the subscription then saves normally. Two actuation traps on the way: the recipient input.mstrd-CapsuleComboBox-input is 0x0 like the Schedule one, but unlike Schedule, clicking .mstrd-CapsuleComboBox-host only FOCUSES it (aria-expanded stays 'false') - the candidate fetch is keystroke-driven, so you must follow the host click with `playwright-cli type`; and the results/message live in a portalled .mstrd-CapsuleComboBox-popup keyed by the input's aria-controls, so a scan for .mstrd-OptGroup picks up the unrelated MY BOOKMARKS list and reads as an empty result set.

```text
# Type=FTP -> LOCATION defaults to 'Users' and the picker is always empty on a stock env
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const inp=d.querySelector("input[placeholder=\"Add Recipients\"]"); inp.closest(".mstrd-CapsuleComboBox-host").setAttribute("data-qa-rcpthost","1"); }'
playwright-cli click '[data-qa-rcpthost="1"]'; sleep 3      # focuses only: aria-expanded stays "false"
playwright-cli type 'a'; sleep 6                            # keystroke drives the fetch
# read the PORTALLED popup (aria-controls), not .mstrd-OptGroup (that is MY BOOKMARKS):
playwright-cli --raw eval '() => { const i=document.querySelector("input[placeholder=\"Add Recipients\"]"); const p=document.getElementById(i.getAttribute("aria-controls")); return {expanded:i.getAttribute("aria-expanded"), msg:(p.querySelector(".mstrd-CapsuleComboBox-message")||{}).innerText}; }'
# => {expanded:"true", msg:"No User found"}   <-- NOT a broken picker: no user owns an FTP address

# WORKING PATH - switch the source radio to Sub-folder, then pick the device
playwright-cli click '[data-feature-id="library-subscription-ftp-locations-from-subfolder-option"]'; sleep 5
playwright-cli click '[data-feature-id="library-subscription-ftp-device-select"]'; sleep 4
playwright-cli --raw eval '() => { const b=document.querySelector("[data-feature-id=library-subscription-ftp-device-select]"); const l=document.getElementById(b.getAttribute("aria-controls")); [...l.querySelectorAll("[role=option]")].find(o=>o.textContent.trim()==="FTP location").setAttribute("data-qa-dev","1"); }'
playwright-cli click '[data-qa-dev="1"]'; sleep 4
# Sub-folder text field is OPTIONAL; Subscribe then only waits on the Schedule gate.
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_FTPFileDelivery, dashboard DSH_SnapshotCapable 8B00C5A16F49008BAFFC13B917D0E1AC, Library 26.08 tec-l-1183620; screenshots 002/003
## The subscription Type control's edit-mode lock is a property of the SUBSCRIPTION's own delivery type, not of the content kind - so the two existing dashboard rules ('Create offers 4 options, Edit offers only 2, control stays ENABLED') do NOT hold for a non-Email dashboard subscription. Re-opening an FTP subscription on the SAME dashboard yields aria-disabled='true', class 'mstrd-DropDownButton mstrd-DropDownButton--disabled mstrd-Select-selected', parent 'mstrd-DropDown mstrd-Select mstrd-Select--disabled', and a real playwright-cli click leaves aria-expanded 'false' with the content div still '--collapsed'. The trap is the option list: unlike the Email case it does NOT narrow - the portalled listbox still holds all FOUR options (Email, File, FTP aria-selected='true', Snapshot). An agent that follows the documented 'open the dropdown first and re-read the portalled list' recipe therefore sees 4 selectable-looking options on a control that cannot be opened at all, and concludes the delivery type is still switchable. Read aria-disabled / the --disabled class on the BUTTON as the authority; the option list proves nothing about reachability. Corollary for fixture builders: File/FTP must be chosen in Create mode (already known), and an FTP subscription additionally can never be converted afterwards.

```text
# EDIT mode, dashboard content, FTP subscription: control LOCKED but list still shows 4 options
playwright-cli --raw eval '() => { const b=document.querySelector("[data-feature-id=library-subscription-type-select]"); const l=document.getElementById(b.getAttribute("aria-controls")); return {label:(b.innerText||"").trim(), ariaDisabled:b.getAttribute("aria-disabled"), cls:b.className, parentCls:b.parentElement.className, opts:[...l.querySelectorAll("[role=option]")].map(o=>o.textContent.trim()+":"+o.getAttribute("aria-selected"))}; }'
# FTP sub  EDIT => label:"FTP", ariaDisabled:"true",
#                  cls:"mstrd-DropDownButton mstrd-DropDownButton--disabled mstrd-Select-selected",
#                  parentCls:"mstrd-DropDown mstrd-Select mstrd-Select--disabled",
#                  opts:["Email:false","File:false","FTP:true","Snapshot:false"]   <-- 4, and MEANINGLESS
# Email sub EDIT => ariaDisabled:"false", opts:["Email:true","Snapshot:false"]     <-- 2, genuinely switchable

# Positive proof the lock is hard (not a flaky no-op) - click and re-read:
playwright-cli click '[data-feature-id="library-subscription-type-select"]'; sleep 4
playwright-cli --raw eval '() => { const b=document.querySelector("[data-feature-id=library-subscription-type-select]"); return {expanded:b.getAttribute("aria-expanded"), content:b.parentElement.querySelector(".mstrd-DropDown-content").className}; }'
# => {expanded:"false", content:"mstrd-DropDown-content mstrd-DropDown-content--collapsed"}

# Same dialog also re-renders the create-time 'Sub-folder' FTP source back as a Users capsule
# reading '(device=FTP location)' - that is the saved device, not a lost setting.
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_FTPFileDelivery, subscription SUB_FTPFileDelivery on dashboard DSH_SnapshotCapable 8B00C5A16F49008BAFFC13B917D0E1AC, Library 26.08 tec-l-1183620; screenshot 006
## The Bursting gate on the Library subscription dialog ('This option is available only if the report, document, or dashboard includes an email attribute on the page-by or group-by') is UNSATISFIABLE from Library for both content kinds that can take an Email subscription, so an agent asked to produce a bursting-enabled fixture will otherwise loop forever hunting for a grouping affordance. For a DASHBOARD the Library dashboard editor exposes no page-by/group-by surface at all: grid visualization EDITOR zones are Rows/Columns/Metrics only; the chapter kebab is Insert Page|Insert Chapter|Duplicate Chapter|Rename|Manage Access; the page kebab is Insert Page|Duplicate Page|Format Page|Rename; File is New Dashboard|Save|Save As...|Rename|Certify|Set as Template|Dashboard Properties|Close; Format is themes/palettes only; the 23-item visualization kebab has no grouping entry; and NO grouping drop zone materialises while an attribute is dragged across the canvas. The only /group/i match in the whole editor is '.item.btn.enterGroupingMode', which is FREE-FORM CANVAS-WIDGET grouping and has nothing to do with data grouping - do not mistake it for the group-by. Putting an email-bearing attribute into the dashboard's dataset and grid does not lift the gate: the switch stays disabled=true / 'ant-switch ant-switch-disabled'. For a REPORT, adding an email attribute to the PageBy axis does not help either - the control is not rendered at all (0 button[role=switch]).

```text
# Dashboard editor: prove there is no data group-by before hunting further
playwright-cli --raw eval '() => [...document.querySelectorAll("body *")].filter(e=>e.offsetParent && /group/i.test((e.getAttribute("aria-label")||"")+" "+(e.getAttribute("title")||"")+" "+(e.getAttribute("data-feature-id")||""))).length'
# => 0

# The only /group/i class in the editor is canvas-widget grouping, and it is only
# visible MID-DRAG - do not read it as a data group-by:
#   .item.btn.enterGroupingMode   (toolbar, right cluster)

# Grid viz EDITOR panel zones (select the viz first) - Rows/Columns/Metrics, no page-by:
playwright-cli --raw eval '() => [...new Set([...document.querySelectorAll("body *")].filter(e=>e.offsetParent && e.getBoundingClientRect().x<270 && e.getBoundingClientRect().x>45 && e.children.length===0 && (e.textContent||"").trim()).map(e=>e.textContent.trim()))]'
# => [... "Visualization 1","Rows","<attr>","Columns","Metrics"]

# Report editor DOES have a PageBy zone, but it still does not surface Bursting:
#   .template-editor-content-pageby  -> 'PageBy (1)|Customer Email'
#   Create Subscription (Type=Email) on that report => 0 button[role=switch], no Bursting label
#   CAUTION: a /Burst/i textContent scan on a report named RPT_BurstingCapable returns 5
#   false hits from the object's OWN NAME - assert on button[role=switch] instead.
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_EmailBursting attempt 2, Library 26.08 tec-l-1183620; screenshots 022/025/028/030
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
## Email Subject is project-wide admin-locked (read-only) for every subscription Type on this lab env, not just Snapshot - do not read this as a Snapshot-feature regression. A sr-only disclaimer text is invisibly present in innerText scans and must not be mistaken for rendered UI copy.

```text
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); return [...d.querySelectorAll(".mstrd-MacroTextBox")].map(e=>({cls:e.className, editable:(e.querySelector(".mstrd-TextAssistant-textbox")||{}).contentEditable})); }'
# => Email Subject box: cls contains "--readonly", editable "false" (BOTH Email and Snapshot types)
#    Note box: cls "...--multiline...", editable "plaintext-only" (both types)
# Distinguish real vs sr-only text: filter out `.mstrd-ScreenReaderText` before trusting innerText
```

Evidence: Create Subscription dialog on tec-l-1183620, DSH_SnapshotCapable. `.mstrd-SubscriptionEmailSubjectInput` DELIVERY field for BOTH Type=Email and Type=Snapshot renders `.mstrd-MacroTextBox--readonly` with the inner `.mstrd-TextAssistant-textbox` carrying contentEditable="false" - confirmed by switching Email<->Snapshot in the same open dialog and re-reading the class both times. A hidden `.mstrd-ScreenReaderText` sibling (position off-screen, 1x1px, NOT visually rendered) carries the string 'The administrator has defined a subject for this application.' - an unscoped `.innerText` read on the dialog picks this sr-only text up as if it were visible copy, which reads exactly like a real on-screen admin-lock disclaimer even though nothing renders it. The Note field (sibling `.mstrd-TextAssistant--multiline`, div[contenteditable=plaintext-only]) IS genuinely editable in both types.
## An Email-Notification toggle saved within ~10s of that subscription's own scheduled nextDelivery tick can still result in one notification email going out for that tick, even though the just-saved config has notSendEmail:true - suggests the imminent/in-flight scheduled delivery job may use a pre-edit snapshot of the subscription rather than re-reading the just-committed config. A Run Now click issued in the same narrow window is confounded with the schedule tick and cannot be used alone to prove the toggle is honoured; a clean re-test away from any schedule boundary is required to isolate the manual-trigger behavior.

```text
# Isolate manual Run Now from schedule-boundary collisions:
# 1) note the subscriptions schedules[0].nextDelivery from the last save's PUT payload (playwright-cli network --filter 'api/subscriptions' --request-body)
# 2) do not trust a Run Now click made within ~30s of nextDelivery as clean evidence either way
# 3) re-run Run Now well clear of nextDelivery (e.g. +90s) and re-check Mailpit to:<addr> scoped to that later window
```

Evidence: SUB_Snapshot_Steps1416 on DSH_SnapshotCapable (tec-l-1183620): edited Email Notification OFF and Saved at ~00:09:50Z (PUT confirmed notSendEmail:true, notificationEnabled:false, schedules[0].nextDelivery=2026-07-29T00:10:00Z - i.e. the every-5min schedule's own tick was due 10 seconds later). Clicked Run Now at 00:10:09Z. Mailpit delivered an email at 00:10:09.886Z with Snippet 'Subscription: SUB_Snapshot_Steps1416' despite the just-saved OFF state. A second, unambiguous re-test - Run Now at 00:11:47Z, >90s clear of any 5-minute schedule boundary - generated a fresh Ready snapshot with ZERO Mailpit messages, proving the manual Run Now path itself correctly honours the OFF flag once isolated from schedule-boundary timing.
## Re-confirms (this run's own earlier finding): a freshly created dashboard Snapshot subscription defaults Email Notification ON, with Email Subject + Note visible while it is on.

```text
playwright-cli click '[data-feature-id="library-subscription-type-select"]'; then click the Snapshot option node; then read button[role=switch] under the 'Email Notification' label's parent for aria-checked
```

Evidence: Create Subscription on DSH_SnapshotCapable dashboard, switched Type to Snapshot: Email Notification switch rendered checked (aria-checked=true, class ant-switch ant-switch-checked), Email Subject field visible with default text 'Your Latest Updates on {&ContentName}', Note field visible with placeholder 'Add a note (optional)'. Screenshot 003-dashboard-snapshot-email-notification-on.png. Dialog was Cancelled (not committed) to avoid an extra fixture.
## For a fresh (not-yet-saved) Document Create Subscription: Type is hard-locked to Snapshot (click physically refused by Playwright, not just a no-op), and Email Notification defaults ON with Subject/Note visible - matching the dashboard toggle-default contract despite the different (no dropdown interaction) path to Snapshot.

```text
playwright-cli click '[data-feature-id="library-subscription-type-select"]' on a document Create Subscription throws TimeoutError 'element is not enabled' instead of silently no-op'ing - a stronger disabled-lock signal than aria-disabled alone
```

Evidence: Create Subscription (Subscribe to Document) on DOC_Subscribable 3C5825571B40942EDF5E1CA344B12CBE: Type control rendered 'Snapshot' with aria-disabled=true, class '...mstrd-DropDownButton--disabled...'; a real playwright-cli click was REFUSED by Playwright itself ('element is not enabled', 12 retries over ~5s) and aria-expanded stayed 'false' / dropdown content class stayed '--collapsed' throughout - proving the lock is enforced at the framework level, not just visually. In the SAME dialog, Email Notification switch read aria-checked=true / class ant-switch ant-switch-checked, and the DELIVERY section text included both 'Email Subject' (default 'Your Latest Updates on {&ContentName}') and 'Note' ('Add a note (optional)'). Screenshot 004-document-snapshot-notification-on-type-locked.png. Dialog was Cancelled (not committed).
## Re-confirms this run's earlier FTP-subscription finding: Playwright's own 'element is not enabled' click refusal is a stronger, load-bearing proof of the Type lock than aria-disabled alone, for a non-Email (FTP) subscription in Edit mode.

```text
playwright-cli click '[data-feature-id="library-subscription-type-select"]' on an Edit-mode FTP subscription throws TimeoutError 'element is not enabled'
```

Evidence: Edit Subscription on SUB_FTPFileDelivery (FTP type, dashboard DSH_SnapshotCapable content): Type control read label 'FTP', aria-disabled='true', class 'mstrd-DropDownButton mstrd-DropDownButton--disabled mstrd-Select-selected', parent class 'mstrd-DropDown mstrd-Select mstrd-Select--disabled'. A real playwright-cli click was REFUSED by Playwright ('element is not enabled', ~5s of retries) and aria-expanded stayed 'false' / dropdown content stayed '--collapsed'. Screenshot 008-ftp-edit-type-locked.png. Dialog Cancelled after inspection; the Type-filter dialog used to locate the row (filtered to FTP-only) was cleared back via Clear All Filters + Apply before exiting, restoring the grid to its unfiltered state (filter button aria-label back to 'Subscription Filters' with no count).
## Confirms (does not change) the existing subscriptions.md contract: a fresh Create Subscription defaults to Type=Email/Format=Excel for both REPORT and DASHBOARD content, and to a hard-locked Type=Snapshot for DOCUMENT content - consistent across content kinds in a single verification pass.

```text
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const typeBtn=d.querySelector("[data-feature-id=library-subscription-type-select]"); const fmtLeaf=[...d.querySelectorAll("*")].find(e=>e.children.length===0 && /^format$/i.test((e.textContent||"").trim())); const fmtBtn=fmtLeaf ? fmtLeaf.parentElement.querySelector("[role=combobox],button,[aria-haspopup]") : null; return { typeLabel: (typeBtn.innerText||"").trim(), fmtLabel: fmtBtn ? (fmtBtn.innerText||"").trim() : null }; }'
```

Evidence: Live-verified Create Subscription defaults across all three content kinds in one session on tec-l-1183620 Library: RPT_Subscribable (83C38ADC3C4E364A295C0BA08651F135) via Share > Subscribe to Report => header 'Create Subscription', Type='Email', Format='Excel'. DOC_Subscribable (3C5825571B40942EDF5E1CA344B12CBE) via Share > Subscribe to Document => Type='Snapshot', aria-disabled='true', locked. DSH_SnapshotCapable (8B00C5A16F49008BAFFC13B917D0E1AC) via Share > Subscribe to Dashboard => Type='Email', Format='Excel'. All three dialogs Cancelled (not committed) to avoid creating extra fixtures. Screenshots 004/006/008 in this run's scenario screenshots dir.
## Switching subscription Type in the Edit dialog clears the Schedule field (Save stays disabled until Schedule is re-picked); Escape closes the WHOLE Edit Subscription dialog (not just an open sub-list), unlike the Type dropdown's Escape-only-closes-itself behavior documented for Create.

```text
playwright-cli --raw eval '() => document.querySelector("input[role=combobox]").value' // => "" right after switching Type, even though Schedule was previously set
# Escape while ANY part of Edit Subscription is open risks closing the whole dialog - avoid Escape here; use explicit clicks/other dismissals instead.
```

Evidence: Edit Subscription dialog on DSH_SnapshotCapable, subscription SUB_CMP11_TypeSwitch: switched Type Email->Snapshot, the Schedule combobox value was silently cleared to empty (verified via input.value===''), which kept the Save button disabled until the schedule was re-picked. A subsequent `playwright-cli press Escape` (intended to close only the schedule/type sub-list) instead closed the ENTIRE .mstrd-SubscriptionDialog, discarding all unsaved edits (Type/Email-Notification changes lost).
## The backend delivery.mode field stays "EMAIL" for BOTH the UI's Email and Snapshot subscription types on a dashboard - the UI's Type is really encoded by delivery.email.sendContentAs (absent/other for Email, "library_snapshot" for Snapshot) plus delivery.email.notSendEmail (the Email-Notification-off suppression flag, only meaningful/present when sendContentAs=library_snapshot). Reading the PUT/POST request body via `playwright-cli network --filter 'api/subscriptions' --request-body` (browser-observed traffic, not a self-issued REST call) is a precise, low-risk oracle for 'read back the saved subscription delivery record' that avoids all the DOM leaf-scan traps documented elsewhere in this file.

```text
playwright-cli network --clear >/dev/null 2>&1
# ...trigger Save via UI...
playwright-cli network --filter 'api/subscriptions' --request-body
# => delivery.mode:"EMAIL", delivery.email.sendContentAs:"library_snapshot"|undefined, delivery.email.notSendEmail:true|false
```

Evidence: playwright-cli network --filter 'api/subscriptions' --request-body captured the PUT https://.../api/subscriptions/A156B811964DA913CF0F508125B08B11 issued by Save on SUB_CMP11_TypeSwitch after switching Type Email->Snapshot and toggling Email Notification off: delivery block was {"mode":"EMAIL",...,"email":{"subject":...,"sendContentAs":"library_snapshot","overwriteOlderVersion":false,"notSendEmail":true}}.
## Although the saved subscription record keeps delivery.email.notSendEmail:true as a stale leftover after switching Type from Snapshot(suppressed) back to Email (see finding :3), that stale flag has NO observed effect on actual delivery: Mailpit confirms the email sends normally and unsuppressed once Type=Email. notSendEmail therefore appears to be interpreted only when sendContentAs="library_snapshot" and is silently ignored/inert once the type is Email - a data-hygiene quirk (the field isn't reset to false), not a functional suppression bug.

```text
playwright-cli tab-new 'http://10.23.33.67:8025/'
playwright-cli fill 'input[placeholder="Search mailbox"]' '<subscription-name>' --submit
# 1-of-1 result, timestamp within the same minute as the Run Now click => delivery succeeded despite stale notSendEmail:true in the saved JSON
```

Evidence: SUB_CMP11_TypeSwitch on DSH_SnapshotCapable: switched Type Snapshot(Email Notification OFF, i.e. delivery.email.notSendEmail:true persisted server-side)->Email via the Edit dialog's Type dropdown, Saved (PUT still showed notSendEmail:true, sendContentAs:"data"), then Run Now (POST /api/v2/subscriptions/<id>/send => 202). Mailpit search for the subscription name returned 1 message delivered within the same minute, subject 'Your Latest Updates on DSH_SnapshotCapable', body 'Subscription: SUB_CMP11_TypeSwitch', Attachment (1) present, recipient mstr1's configured address - i.e. a normal, unsuppressed email was delivered.
## 4th independent confirmation this run: the Bursting control is completely absent (not just disabled) from Edit Subscription for dashboard Email content, matching the already-documented PRODUCT_GAP. A subscription literally named SUB_EmailBursting has zero Bursting UI to inspect in Edit mode, so any scenario premised on comparing/restoring a stored bursting config round-trip is unexecutable as written.

```text
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); return {burstNodes:[...d.querySelectorAll("*")].filter(e=>/Burst/i.test(e.textContent||"")).length, switches:d.querySelectorAll("button[role=switch]").length}; }'
```

Evidence: Edit Subscription dialog opened on the actual SUB_EmailBursting fixture (Type=Email, content DSH_SnapshotCapable): DOM probe returned {typeLabel:'Email', typeAriaDisabled:'false', burstNodes:0, switches:0, hasBurstingLabel:false}. RECIPIENTS section rendered exactly 'Deliver | To | mstr1 | Allow recipients to unsubscribe | Send preview now to all recipients' with no Bursting field anywhere. Screenshot 002-edit-subscription-no-bursting.png.
## The 'Email Subject' field label in the subscription dialog is NOT a DOM leaf (same trap already documented for 'Bursting') - it wraps a nested info-icon element, so a children.length===0 leaf-text-equality scan for 'Email Subject' always returns false-negative even when the field is present and Email Notification is ON. Match the label's first text-node child instead, or fall back to a DELIVERY-section substring match.

```text
[...d.querySelectorAll('label')].find(e=>e.firstChild && e.firstChild.nodeType===3 && e.firstChild.textContent.trim()==="Email Subject")
```

Evidence: In Edit Subscription for SUB_MigratedSnapshot (Snapshot type, dashboard DSH_SnapshotCapable), a leaf-scan for e.children.length===0 && e.textContent.trim()==="Email Subject" returned zero matches even though the field was visibly rendered (screenshot 006) and the DELIVERY section innerText plainly contained 'Email Subject'. Walking document.querySelectorAll('label') showed the label's firstChild (text node) reads 'Email Subject' but the label itself has a nested .mstrd-InfoIcon child, so textContent for the whole label is 'Email SubjectThe administrator has defined a subject...' and it is not children.length===0.
## A synthetic JS .click() on an inline row action button in the Subscriptions ReactVirtualized grid does not actuate when the row is DOM-present but outside the visible viewport rect - scroll the row's rect.y into [0, window.innerHeight] first, then use a real playwright-cli click (not eval .click()) on a tagged selector.

```text
const r=[...document.querySelectorAll('.ReactVirtualized__Table__row')].find(x=>/NAME/.test(x.innerText)); const rect=r.getBoundingClientRect(); if(rect.y<0||rect.y>window.innerHeight){/* adjust grid.scrollTop and retry */}
```

Evidence: A JS `.click()` dispatched via --raw eval on a virtualized Subscriptions grid row's Unsubscribe button (after hiding .ant-tooltip) silently no-opped THREE consecutive times when the target row was rendered outside the actual viewport (row.getBoundingClientRect().y=1082 with window.innerHeight=1050) even though the row existed in the DOM and the eval call reported clicked:true. Re-reading the row text after each attempt showed the unchanged 5-field row (no 'Unsubscribe?' confirmation). Only after scrolling the '.ReactVirtualized__Table__Grid' container so the row's rect.y fell inside [0, innerHeight] (tagging the button with a data attribute and using a REAL `playwright-cli click` selector, not a synthetic .click()) did the row swap to the inline 'Unsubscribe?/Yes/No' confirmation on the first attempt.
## The Snapshot delivery type and its DELIVERY-section field labels (Email Notification, Email Subject, Schedule, Note) render as clean localized English strings in both the Subscriptions grid Type column, the Type filter checkbox list, and the Edit Subscription dialog - no raw i18n key (e.g. STR_xxx) or untranslated placeholder was observed anywhere in the dialog's innerText dump.

```text
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const b=d.querySelector("[data-feature-id=library-subscription-type-select]"); return { typeLabel: (b.innerText||"").trim(), fullText: d.innerText.replace(/\s*\n\s*/g,"|") }; }'
```

Evidence: Library 26.08 (11.6.0800.01359), Subscriptions grid + Edit Subscription dialog for SUB_SnapshotNotifyOn_master on DSH_SnapshotCapable. Type filter dialog innerText included 'Snapshot' as a plain checkbox label alongside Personal View/History List/Cache/Alert/Mobile/Email/File/FTP/Print. Grid Type column showed 'Snapshot' text for 5 rows. Edit Subscription dialog full innerText: 'Type|Snapshot|...DELIVERY|Email Notification|Email Subject|...Schedule|every 5min|...Note|Date: {&Date}|Time: {&Time}|...'.
## A privilege-gated scenario (AC5: 'user without Subscribe to email privilege') can be dispatched to an execution unit whose Environment Pool/credential env vars provision only the single default (fully-privileged) account, with no restricted-persona slot at all - the scenario is then structurally unexecutable without either switching accounts (forbidden by the run's 'do not switch accounts' / one-login-attempt-cap rules) or guessing credentials (also forbidden). This is a fixture/dependency gap, not a product defect: the account (USR_NoEmailPriv) exists in inventory but its credentials were never wired into this unit's Environment Pool.

```text
env | grep '^QA_' | sort   # => only QA_LIBRARY_DEFAULT_USER=mstr1 and QA_LIBRARY_DEFAULT_PASS; no QA_LIBRARY_<RESTRICTED-SLOT>_* vars present for USR_NoEmailPriv
```

Evidence: Task's Environment Pool section listed only one role/slot row (library.default -> mstr1), and env scan (env | grep ^QA_) found only QA_LIBRARY_DEFAULT_USER/PASS. Scenario CMP-3/[AC5] requires 'a user without the Subscribe to email privilege' (USR_NoEmailPriv, object_id 2BF6C9548E422B030BB7B083D0077874 per objects_to_create/metadata.json) to inspect the subscription Type selector. mstr1 was independently confirmed to HOLD the Subscribe to email privilege in this same run (campaign_4ba7a04b:master observed Type defaulted to Email with options Email(selected)/File/FTP/Snapshot for mstr1 on DSH_SnapshotCapable), so mstr1 cannot stand in for the restricted persona, and the run gave this unit no credentials for any other account.
## A transient .mstrd-LibraryViewCurtain--transparent overlay can persist visible after closing the Subscription Filters dialog via Escape and blocks the next grid row action; hide it and JS-click through, same recovery pattern as the already-documented stale ant-tooltip trap.

```text
playwright-cli --raw eval '() => { document.querySelectorAll(".mstrd-LibraryViewCurtain").forEach(c=>c.style.display="none"); document.querySelectorAll(".ant-tooltip").forEach(t=>t.style.display="none"); document.querySelector("[data-qa-edit=\"1\"]").click(); }'
```

Evidence: After closing the Subscription Filters dialog with Escape, a full-viewport .mstrd-LibraryViewCurtain.mstrd-LibraryViewCurtain--transparent element remained in the DOM with visible size (1680x1050) and intercepted a Playwright click on a row's inline Edit button, producing 10x 'element is not visible, enabled and stable' / 'intercepts pointer events' retries with the dialog never opening. Hiding the curtain (style.display='none') and firing a JS .click() on the tagged Edit button opened the Edit Subscription dialog immediately; the curtain node itself reverted to display:none/0x0 size afterward with no further effect.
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

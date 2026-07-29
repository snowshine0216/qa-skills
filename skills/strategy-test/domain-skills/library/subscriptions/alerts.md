**Purpose:** Alert subscriptions — a different dialog family with a different authoring path, and the one blocking step in it.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [email-notification.md](email-notification.md), [schedule-and-recipients.md](schedule-and-recipients.md), [grid-and-row-actions.md](grid-and-row-actions.md), [bursting.md](bursting.md), [snapshot-and-create.md](snapshot-and-create.md), [rest-api.md](rest-api.md), [delivery-oracles.md](delivery-oracles.md), [entry-points.md](entry-points.md), [localization.md](localization.md)

## An **Alert** subscription is NOT authorable from the Subscribe dialog. `navbar-share` > `share-subscribe` ("Subscribe to Dashboard") opens `.mstrd-SubscriptionDialog` whose `Type` offers only **Email / File / FTP / Snapshot** — there is no Alert entry anywhere in that dialog. The only entry point is the **per-visualization** hover kebab `[aria-label="Visualization Options"]`, whose 3-item mstrmojo menu is `Show Data · Export · Alert`. Clicking `Alert` opens a **different** dialog `.mstrd-AlertDetailsDialog` (title `Subscribe Alert`, primary button `Subscribe`). The kebab is hover-only and its React handler races a plain `playwright-cli click`, so hover the viz first then JS-click the visible twin. The saved record lands in the Subscriptions grid with `Type = Alert`.

```text
playwright-cli hover '.mstrmojo-VIBox'
playwright-cli --raw eval '() => { const b=[...document.querySelectorAll("[aria-label=\"Visualization Options\"]")].filter(e=>e.offsetHeight>0); b[0].click(); }'
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrmojo-ui-Menu")].filter(e=>{const r=e.getBoundingClientRect(); return r.width>50&&r.height>20;}).map(e=>e.innerText)'
# => ["Show Data\nExport\nAlert"]
# tag the item then real-click it (mstrmojo menu items need a real click):
playwright-cli --raw eval '() => { const i=[...document.querySelectorAll(".mstrmojo-ui-Menu .mstrmojo-ui-Menu-item")].find(e=>e.offsetHeight>0 && e.textContent.trim()==="Alert"); i.setAttribute("data-qa","alertitem"); }'
playwright-cli click '[data-qa="alertitem"]'   # -> .mstrd-AlertDetailsDialog "Subscribe Alert"
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_Alert), Library 26.08 on tec-l-1183620, dashboard DSH_GrossRevenue 86D930827A431407738EDFB38FAE14D3

## The Alert subscription surfaces use a **third dialog class family**, distinct from the Create/Edit Subscription dialogs already documented. Create = `.mstrd-AlertDetailsDialog` (title `Subscribe Alert`); **Edit = `.mstrd-SubscriptionEditDialog`, whose inner main carries the modifier `.mstrd-SubscriptionEditDialog-main--isAlert`** — that class is the cheapest structural oracle that a stored record is an alert. Probing for `.mstrd-AlertDetailsDialog` or `.mstrd-SubscriptionDialog` after clicking row-action `Edit` on an alert returns **null**, which reads as "no dialog opened". Recipient chips are `.mstrd-RecipientCapsule` here, NOT the `.mstrd-Capsule` used by the Create Subscription dialog. There is **no `Type` / `deliveryType` combobox at all** in the alert Edit dialog (`[class*=deliveryType]` = 0); the closest control is `Send Through`, which is rendered **disabled** (`mstrd-DropDownButton--disabled`, `aria-disabled="true"`) with the value `Email`.

```text
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionEditDialog");
  return { isAlert: !!d.querySelector(".mstrd-SubscriptionEditDialog-main--isAlert"),
           hasDeliveryTypeArea: !!d.querySelector("[class*=deliveryType]"),
           sendThrough: (()=>{const c=[...d.querySelectorAll("[role=combobox]")].filter(e=>e.offsetHeight>0)[0];
                              return {t:c.textContent.trim(), disabled:c.getAttribute("aria-disabled")};})() }; }'
# => { isAlert:true, hasDeliveryTypeArea:false, sendThrough:{t:"Email", disabled:"true"} }
# TRAP: drop the offsetHeight filter and index [0] resolves to a HIDDEN combobox whose
# aria-disabled is "false" -> you will wrongly report the Send Through control as editable.
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_Alert), Library 26.08 on tec-l-1183620

## Building the alert **Condition** is the only blocking step of `Subscribe Alert` (the `Subscribe` button stays disabled until both `Highlight Metric` and a non-empty condition are set). The `Condition` add control is `[class*=conditionAddButton]`; it inserts a placeholder row whose only handle is `span.mstrmojo-text.empty-cond` (text `Empty condition`). Clicking it opens a legacy mstrmojo `.mstrmojo-vi-ui-ConditionEditor` (`New Condition`) that is **positioned with an inline `style.left` that can be NEGATIVE (observed `-68px`) and simultaneously scrolls `document.body` horizontally (`document.body.scrollLeft = 608`, `scrollWidth 5080`)** — the whole app shifts left, the editor hangs off-screen, and screenshots look broken. Reset both, then drive it. Its option rows are `div.item.unit` (they have child icon nodes, so a `children.length === 0` text filter finds **nothing**). Once OK'd, the condition renders in the parent dialog as `.mstrmojo-cond-contents`.

```text
playwright-cli --raw eval '() => { document.body.scrollLeft = 0;
  const ed = document.querySelector(".mstrmojo-vi-ui-ConditionEditor"); ed.style.left = "300px"; }'
# Based on / Operator options are div.item.unit -- match on textContent, NOT on leaf nodes
playwright-cli --raw eval '() => { const ed=document.querySelector(".mstrmojo-vi-ui-ConditionEditor");
  const el=[...ed.querySelectorAll("*")].find(e=>e.textContent.trim()==="Gross Revenue" && e.className.toString().includes("item"));
  el.setAttribute("data-qa","condMetric"); }'
playwright-cli click '[data-qa="condMetric"]'
# operators offered: Equals | Does not equal | Greater than | Greater than or equal to | Less than |
#                    Less than or equal to | Between | Not between | Is Null | Is Not Null
playwright-cli fill '[data-qa="condVal"]' '1000000'    # .mstrmojo-TextBox inside the editor
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_Alert), Library 26.08 on tec-l-1183620

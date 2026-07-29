**Purpose:** The Bursting toggle and its page-by/group-by gate — a confirmed PRODUCT_GAP from Library, documented so the next agent does not spend a run hunting for a grouping affordance that is not there.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [email-notification.md](email-notification.md), [schedule-and-recipients.md](schedule-and-recipients.md), [grid-and-row-actions.md](grid-and-row-actions.md), [snapshot-and-create.md](snapshot-and-create.md), [rest-api.md](rest-api.md), [delivery-oracles.md](delivery-oracles.md), [entry-points.md](entry-points.md), [alerts.md](alerts.md), [localization.md](localization.md)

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

## 4th independent confirmation this run: the Bursting control is completely absent (not just disabled) from Edit Subscription for dashboard Email content, matching the already-documented PRODUCT_GAP. A subscription literally named SUB_EmailBursting has zero Bursting UI to inspect in Edit mode, so any scenario premised on comparing/restoring a stored bursting config round-trip is unexecutable as written.

```text
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); return {burstNodes:[...d.querySelectorAll("*")].filter(e=>/Burst/i.test(e.textContent||"")).length, switches:d.querySelectorAll("button[role=switch]").length}; }'
```

Evidence: Edit Subscription dialog opened on the actual SUB_EmailBursting fixture (Type=Email, content DSH_SnapshotCapable): DOM probe returned {typeLabel:'Email', typeAriaDisabled:'false', burstNodes:0, switches:0, hasBurstingLabel:false}. RECIPIENTS section rendered exactly 'Deliver | To | mstr1 | Allow recipients to unsubscribe | Send preview now to all recipients' with no Bursting field anywhere. Screenshot 002-edit-subscription-no-bursting.png.

## The **Bursting** toggle in the Library Create/Edit Subscription dialog (RECIPIENTS column) is gated on **content shape, not on permissions or delivery type**. It is `disabled` unless the content exposes at least one attribute carrying a form whose `baseFormType === "email"`. The client derives this from `GET /api/subscriptions/bursting?contentId=<id>&contentType=<dossier|report|document>` (cookie-bound, no auth-token header needed): it keeps only those `burstingAttributes[]` that have an email form and stores them as `burstInfo.addressAttrs`; the toggle's `disabled = !addressAttrs.length || !isOwner`. Consequence for fixtures: **a plain metric/text dashboard can never carry bursting** — the tooltip ("available only if the report, document, or dashboard includes an email attribute on the page-by or group-by") is literal. On tec-l-1183620 the working fixture is the Tutorial dossier `Dashboard with email attribute form` (`EB6E80E7FB42306E9F683C85B0CC7D6B`, /Shared Reports), whose `Customer` attribute has an `Email:email` form. Note the endpoint is content-kind sensitive: the same `Customer` data as a **report** (`customer with email`) returns `burstingAttributes: []` because a report only offers its **page-by** units.

```text
# Is bursting even possible for this content? (read-only probe, do this BEFORE opening the dialog)
playwright-cli --raw eval 'async () => { const P="<projectId>", C="<contentId>";
  const r = await fetch(`/MicroStrategyLibrary/api/subscriptions/bursting?contentId=${C}&contentType=dossier`,
    {credentials:"include", headers:{"X-MSTR-ProjectID":P}});
  const j = await r.json();
  return (j.burstingAttributes||[]).map(a => a.name+": "+(a.forms||[]).map(f=>f.name+":"+f.baseFormType).join(",")); }'
# DSH_GrossRevenue => ["Category: DESC:text"]          -> toggle stays DISABLED
# Dashboard with email attribute form => ["Customer: First Name:text,Last Name:text,ID:number,Email:email"] -> ENABLED

# The disabled state is structural, not just visual:
#   .mstrd-SubscriptionForm-field--disabled  +  button.ant-switch[disabled] aria-checked="false"
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_EmailBursting), Library 26.08 on tec-l-1183620. Gate de-minified out of `dossier-main.d7cb4d2474ab27ac.js` (components `Cr`=SubscriptionRecipientSettings and `AL`=Bursting toggle) and confirmed against live `GET /api/subscriptions/bursting` for two different dossiers.

## Turning **Bursting** on rewrites the whole RECIPIENTS column and changes what a recipient may be. The plain `To` recipient picker is replaced by **Send By** (the address attribute form, auto-selected when only one candidate exists), **Device**, and **Slice By** (one delivery per element of the slicing attribute) — and `Deliver` degrades to **Cc / Bcc only**. The recipient suggestion list is filtered to `type ∈ {user, contact}`, so a **personal address such as `ai-admin-1-webmail` is NOT selectable in bursting mode**; pick the *user* `ai-admin-1` and the server resolves its `isDefault` address. Bursting also **deletes** `personalization.contentModes:["bookmark"]` (and `bookmarkIds`/`newBookmarkName`), which matters on the edit path: the toggle only renders on an existing subscription when the content has **no** bookmark content-mode, so a bookmark-backed subscription can never be converted to bursting after the fact. Stored shape: `contents[0].personalization.bursting = {addressAttributeId, formId, deviceId, slicingAttributes:["<attrId>~<name>"]}`. Also note the `Note` field on CREATE is relabelled **`Message`** on EDIT — same stored value.

```text
# enable bursting, then set the device (Webmail => Mailpit) and Cc recipients
playwright-cli click '.mstrd-SubscriptionRecipientSettings button.ant-switch'
# Device dropdown: options Generic email | MCP Email | Microsoft Outlook | ... | Webmail
playwright-cli click '.mstrd-RecipientInputGroup-cc'          # reveals the Cc CapsuleComboBox
playwright-cli click '.mstrd-RecipientInputGroup .mstrd-RecipientComboBox .mstrd-CapsuleComboBox-host'
# then focus .mstrd-CapsuleComboBox-input and type the USER login (NOT the -webmail personal address)

# stored proof
#   "bursting": {"slicingAttributes":["8D679D3C...~Customer"],"addressAttributeId":"8D679D3C...",
#                "deviceId":"8D6C107EBD0F46EDB4365991E812C055","formId":"8D67A367..."}
#   "recipients":[{"name":"ai-admin-1","type":"user","includeType":"CC"}, ...]
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_EmailBursting), Library 26.08 on tec-l-1183620.

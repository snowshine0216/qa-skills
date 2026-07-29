**Purpose:** The Create/Edit Subscription dialog itself — the Type control and its portalled option list, how the option set and the enabled/disabled state differ by content kind AND by the subscription's own delivery type, the dialog's section/field map, and the leaf-scan traps that make a present field read as absent.
**Related:** [README.md](README.md), [email-notification.md](email-notification.md), [schedule-and-recipients.md](schedule-and-recipients.md), [grid-and-row-actions.md](grid-and-row-actions.md), [bursting.md](bursting.md), [snapshot-and-create.md](snapshot-and-create.md), [rest-api.md](rest-api.md), [delivery-oracles.md](delivery-oracles.md), [entry-points.md](entry-points.md), [alerts.md](alerts.md), [localization.md](localization.md)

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

## The 'Email Subject' field label in the subscription dialog is NOT a DOM leaf (same trap already documented for 'Bursting') - it wraps a nested info-icon element, so a children.length===0 leaf-text-equality scan for 'Email Subject' always returns false-negative even when the field is present and Email Notification is ON. Match the label's first text-node child instead, or fall back to a DELIVERY-section substring match.

```text
[...d.querySelectorAll('label')].find(e=>e.firstChild && e.firstChild.nodeType===3 && e.firstChild.textContent.trim()==="Email Subject")
```

Evidence: In Edit Subscription for SUB_MigratedSnapshot (Snapshot type, dashboard DSH_SnapshotCapable), a leaf-scan for e.children.length===0 && e.textContent.trim()==="Email Subject" returned zero matches even though the field was visibly rendered (screenshot 006) and the DELIVERY section innerText plainly contained 'Email Subject'. Walking document.querySelectorAll('label') showed the label's firstChild (text node) reads 'Email Subject' but the label itself has a nested .mstrd-InfoIcon child, so textContent for the whole label is 'Email SubjectThe administrator has defined a subject...' and it is not children.length===0.

## Create Subscription dialog field map in Library 26.08 (dashboard content). The dialog root is `.mstrd-Dialog.mstrd-SubscriptionDialog`; every labelled field is a `.mstrd-SubscriptionForm-area`. `Type` offers **Email · File · FTP · Snapshot** on CREATE but only **Email · Snapshot** on EDIT. `Format` (under Type=Email) offers **Excel · CSV · PDF · Google Sheets** and has **no Snapshot entry** — so the pre-26.08 "Email delivery whose content format is snapshot" record is **not authorable through the UI on this build** and must be written with a REST `PUT`. Selecting `Type = Snapshot` replaces the whole CONTENT column (Format/Range/Contents/Filter/File Name all disappear, only Bookmark remains) and adds an `Email Notification` switch to the DELIVERY column.

```text
playwright-cli fill ".mstrd-SubscriptionTopSettings-name input.mstrd-Input" "SUB_Name"
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrd-SubscriptionForm-area")].map(e=>({cls:e.className, t:e.textContent.trim().slice(0,60)}))'
# areas: …-name | …-deliveryType | …-bookmark | Format | Range | Contents/Filter | File Name |
#        …-EmailSubjectInput | Schedule | Note
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_SnapshotByFormat), Library 26.08 on tec-l-1183620

## `.mstrd-SubscriptionDialog-advancedButton` matches **TWO** elements; the first has a zero-size bounding box, so a plain `playwright-cli click '.mstrd-SubscriptionDialog-advancedButton'` resolves to the hidden one and hangs on `waiting for locator` until it times out — with no hint that a visible twin exists. Same shape applies to any `mstrd-IconButton` duplicated for responsive layouts: filter by `getBoundingClientRect().width > 0` and JS-click the survivor.

```text
playwright-cli --raw eval '() => { const b=[...document.querySelectorAll("[class*=advancedButton]")].find(e=>e.getBoundingClientRect().width>0); b.click(); return {clicked:!!b}; }'
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_PlainEmail), Library 26.08 on tec-l-1183620

## A **multi-content subscription is NOT authorable anywhere in the Library 26.08 UI** — every entry point is single-content. (1) `navbar-share > share-subscribe` opens `.mstrd-SubscriptionDialog` with exactly one `.mstrd-SubscriptionContentSettings-briefInfo` (thumbnail + name) and **no add-content control at all** — the only buttons in the whole dialog are `Advanced Settings`, `Close`, `MY BOOKMARKS`, a capsule `Delete`, `Cancel`, `Subscribe`. (2) The Browse-Folders **multi-select context menu ("2 items") has no Subscribe entry** — its full inventory is `Open in New Tab · Edit in New Tab · Favorite · New Group · Create Snapshot · Copy to... · Move to... · Delete · Create Shortcut`. (3) The Subscriptions grid page itself has **no create/new button** (only per-row `Run Now | Edit | Unsubscribe` plus `Add Group`). (4) Library **Groups** expose no subscribe action either. The fixture therefore has to be written with `POST /api/subscriptions` carrying a 2-element `contents[]`; a body whose contents omit `personalization.contentModes` / `bookmarkIds` entirely is accepted (201) and does **not** trip the `ERR006 "Not allowed to update between normal subscription and library subscription"` guard.

```text
# proof the create dialog is single-content
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog");
  return { contentBlocks: d.querySelectorAll("[class*=SubscriptionContentSettings-briefInfo]").length,
           buttons: [...d.querySelectorAll("button,[role=button]")].filter(e=>e.getBoundingClientRect().width>0)
                     .map(e=>e.getAttribute("aria-label")||e.textContent.trim()) }; }'
# => { contentBlocks: 1, buttons: ["Advanced Settings","Close","MY BOOKMARKS","Delete","Cancel","Subscribe"] }

# REST fallback body (201) - two contents, no contentModes
#   contents: [ {id:<reportId>,  type:"report",  personalization:{compressed:false, formatMode:"CURRENT_PAGE", viewMode:"BOTH", formatType:"EXCEL"}},
#               {id:<dossierId>, type:"dossier", personalization:{compressed:false, formatMode:"ALL_PAGES",   viewMode:"BOTH", formatType:"EXCEL"}} ]
#   recipients: [{id:<addressId>, type:"personal_address", includeType:"TO"}]
#   delivery: {mode:"EMAIL", contactSecurity:false, notificationEnabled:false,
#              email:{subject, message, sendContentAs:"data", overwriteOlderVersion:false},
#              applicationId:"C2B2023642F6753A2EF159A75E0CFF29"}
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_MultiContent), Library 26.08 on tec-l-1183620

## For **document** content the Create Subscription dialog's `Type` control is **hard-locked to Snapshot**. `navbar-share > share-subscribe` (label `Subscribe to Document`) opens the ordinary `.mstrd-SubscriptionDialog`, but its `deliveryType` combobox carries `mstrd-DropDownButton--disabled` + `aria-disabled="true"` with value `Snapshot` — while the option list still enumerates `Email · File · FTP · Snapshot` (create) / `Email · Snapshot` (edit) and **every option's own `aria-disabled` is `null`**. So an option-level probe reports the list as fully selectable and you will wrongly conclude a document Email/File/FTP subscription is authorable — it is **not authorable anywhere in the Library 26.08 UI**. Read the *combobox*, never the options. Contrast dashboard content (`DSH_GrossRevenue`), where the same dialog opens `Type = Email` with an **enabled** combobox. The stored document record is `delivery.mode:"EMAIL"` + `delivery.email.sendContentAs:"library_snapshot"`, `contents[0].type:"document"`, personalization `{compressed:false, formatMode:"ALL_PAGES", viewMode:"BOTH", contentModes:["bookmark"], bookmarkIds:[…]}` — note **`formatMode: "ALL_PAGES"` for a document**, where the equivalent dashboard snapshot stored `CURRENT_PAGE`; that is the document delivery-granularity default and it is **not** exposed as any control in the Snapshot form (Format/Range/Contents/Filter/File Name are all absent; only `Bookmark` remains).

```text
playwright-cli click '[data-feature-id="navbar-share"]'
playwright-cli click '[data-feature-id="share-subscribe"]'    # label: "Subscribe to Document"
# READ THE COMBOBOX, NOT THE OPTIONS - options look enabled even when the control is locked
playwright-cli --raw eval '() => { const dt=document.querySelector(".mstrd-SubscriptionTopSettings-deliveryType");
  const cb=[...dt.querySelectorAll("[role=combobox]")].filter(e=>e.offsetHeight>0)[0];
  return { value: cb.textContent.trim(), locked: /--disabled/.test(String(cb.className)),
           ariaDisabled: cb.getAttribute("aria-disabled"),
           options: [...dt.querySelectorAll(".mstrd-Option")].map(e=>({t:e.textContent.trim(), dis:e.getAttribute("aria-disabled")})) }; }'
# document  => { value:"Snapshot", locked:true,  ariaDisabled:"true", options: all four with dis:null }
# dashboard => { value:"Email",    locked:false, ariaDisabled:null }
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_DocumentContent), Library 26.08 on tec-l-1183620, document DOC_MultiDataset E514FCD21D41F1D782F71BA5191139DE

## The Library subscription dialog gates required fields by DISABLING the primary button, not by emitting error text — with a schedule chosen and zero recipients, `Abonnieren`/`Subscribe` stays `disabled=true` and no error string is rendered anywhere in the dialog. The one inline validation string that IS reachable (and IS localized) comes from the recipient combobox when the typed token resolves to nothing: `Kein Benutzer gefunden` / `No user found`, offered alongside `Neue Adresse hinzufügen`. Any i18n or negative-path scenario that expects a required-field error message on this dialog will false-fail; assert the disabled primary button instead.

```text
# Required-field gate = disabled primary button, NOT an error string
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog, .mstrd-Dialog");
  const b=[...d.querySelectorAll("button")].find(x=>/Subscribe|Abonnieren|Save|Speichern/.test(x.textContent));
  return { primary:b.textContent.trim(), disabled:b.disabled,
           errs:[...d.querySelectorAll("[class*=rror],[role=alert]")].filter(e=>e.offsetHeight>0).length }; }'
# zero recipients + schedule set -> { disabled:true, errs:0 }

# Recipient capsule removal (the X is a nested role=button, not a class on the capsule):
playwright-cli click '.mstrd-Capsule-delete'          # aria-label "Delete" / "Löschen"
# Reachable inline validation: type a non-resolving token into .mstrd-RecipientComboBox
```

Evidence: BCIN-8194 Stage-5 LOC_German, subscription dialog on Library 26.08

## Switching `Type` **Email → Snapshot → Email inside a single open Edit-Subscription dialog** (no Save/reload in between) removes the whole Bursting/Send-By/Slice-By/Device section from the client draft and does **not** restore it on switching back — the RECIPIENTS column collapses to a plain `Deliver` (To/Cc) picker and the CONTENT column gains a `Bookmark` field, exactly as if the subscription had never had bursting configured. `document.querySelector('.mstrd-SubscriptionRecipientSettings button.ant-switch')` is `null` post-round-trip (not merely unchecked — the control is structurally absent). Crucially this is **draft-only**: since nothing was saved, a read-only `GET /api/subscriptions/{id}` taken right after the round trip still returned the full original `bursting` object (`{slicingAttributes, addressAttributeId, deviceId, formId}`) untouched, proving persisted storage was never dropped. Clicking `Cancel` (no unsaved-changes confirm prompt appears) discards the broken draft cleanly, and reopening `Edit` on the same row re-fetches storage fresh — Bursting renders `checked=true` again with `Send By=Customer:Email` / `Device=Webmail` fully intact. So the config **is** safely restorable, but only via **Cancel + reopen**, never by continuing to interact with the same open dialog. **Latent risk (not exercised — no Save was issued, to avoid destructively mutating the only known bursting fixture):** the post-round-trip draft now carries a `Bookmark` content-mode, and a prior captured finding in this file established that a bookmark content-mode permanently blocks a subscription from ever being converted back to bursting. So if a user clicked **Save** instead of **Cancel** in this exact post-round-trip state, the bursting configuration would very likely be silently and irrecoverably destroyed in storage, with zero warning UI at any point in the flow.

```text
# Post-round-trip draft: Bursting section entirely gone (not just unchecked)
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionEditDialog");
  const rec=d.querySelector(".mstrd-SubscriptionRecipientSettings");
  return { burstSwitch: rec.querySelector("button.ant-switch"), recipientText: rec.textContent.trim() }; }'
# => { burstSwitch: null, recipientText: "RecipientsDeliverToCcAai-admin-1Aai-admin-2Allow recipients to unsubscribeSend preview now to all recipients" }

# Storage was never touched (no Save issued) -- read-only proof
playwright-cli --raw eval 'async () => { const r = await fetch("/MicroStrategyLibrary/api/subscriptions/43BA86208740C1522B209E9CEE2421F7", {credentials:"include"});
  const j = await r.json(); return j.contents[0].personalization.bursting; }'
# => { slicingAttributes:["8D679D3C11D3E4981000E787EC6DE8A4~Customer"], addressAttributeId:"8D679D3C...",
#      deviceId:"8D6C107EBD0F46EDB4365991E812C055", formId:"8D67A367..." }   -- fully intact, unsaved draft never wrote through

# Restore path: Cancel (no confirm prompt) then reopen Edit -> fresh GET renders full bursting config again
playwright-cli click "button:has-text('Cancel')"
# ... reopen Edit on the same row ...
# => Bursting switch checked=true, Send By=Customer:Email, Device=Webmail all restored
```

Evidence: BCIN-8194 scenario campaign_2e248a89:master (SUB_EmailBursting, 43BA86208740C1522B209E9CEE2421F7, Tutorial dossier "Dashboard with email attribute form"), Library 26.08 on tec-l-1183620

## The `Type` combobox in the Create/Edit Subscription dialog is interactive **only** at create time on a Dashboard's Share → "Subscribe to Dashboard" flow (options observed: `Email | File | FTP | Snapshot`). It is `[disabled]` in three other situations verified independently: (1) at create time on a Document via Share → "Subscribe to Document" — the combobox pre-selects `Snapshot` directly with no dropdown interaction offered at all; (2) in the Edit dialog for any already-saved subscription regardless of channel — verified against a document-content subscription (Type=Snapshot, disabled) and a freshly-saved File subscription (Type=File, disabled); (3) implicitly, this means a subscription's delivery channel can only ever be chosen once, at Dashboard-create time — Document subscriptions and all post-save Edits have no channel-switch UI at all, matching `subscriptions.md`'s existing note that "Send Through is often disabled" but clarifying it is **always** disabled post-create, not merely "often".

```text
# Dashboard create-time Type combobox: interactive, 4 options
playwright-cli click <Type-combobox-ref>
# => listbox "Type": option "Email" [selected], option "File", option "FTP", option "Snapshot"

# Document create-time Type combobox: disabled, pre-set
# dialog "Create Subscription" -> combobox "Type" [disabled]: generic "Snapshot"

# Edit dialog (any channel, any content type): disabled
# dialog "Edit Subscription" -> combobox "Type" [disabled]: generic "<File|Snapshot|...>"
```

Evidence: BCIN-8194 scenario campaign_3e0513e4:master (DSH_GrossRevenue B7CA92F04B9FAE8D941C3E9B7E0CD754/86D930827A431407738EDFB38FAE14D3, DOC_MultiDataset E514FCD21D41F1D782F71BA5191139DE, SUB_DocumentContent, Library 26.08 on tec-l-1183620)

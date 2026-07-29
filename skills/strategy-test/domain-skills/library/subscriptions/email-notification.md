**Purpose:** The Email Notification switch and everything conditional on it — the default-ON trap, the DELIVERY fields that unmount when it is off, and the admin-locked Email Subject.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [schedule-and-recipients.md](schedule-and-recipients.md), [grid-and-row-actions.md](grid-and-row-actions.md), [bursting.md](bursting.md), [snapshot-and-create.md](snapshot-and-create.md), [rest-api.md](rest-api.md), [delivery-oracles.md](delivery-oracles.md), [entry-points.md](entry-points.md), [alerts.md](alerts.md), [localization.md](localization.md)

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

## Email Subject is project-wide admin-locked (read-only) for every subscription Type on this lab env, not just Snapshot - do not read this as a Snapshot-feature regression. A sr-only disclaimer text is invisibly present in innerText scans and must not be mistaken for rendered UI copy.

```text
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); return [...d.querySelectorAll(".mstrd-MacroTextBox")].map(e=>({cls:e.className, editable:(e.querySelector(".mstrd-TextAssistant-textbox")||{}).contentEditable})); }'
# => Email Subject box: cls contains "--readonly", editable "false" (BOTH Email and Snapshot types)
#    Note box: cls "...--multiline...", editable "plaintext-only" (both types)
# Distinguish real vs sr-only text: filter out `.mstrd-ScreenReaderText` before trusting innerText
```

Evidence: Create Subscription dialog on tec-l-1183620, DSH_SnapshotCapable. `.mstrd-SubscriptionEmailSubjectInput` DELIVERY field for BOTH Type=Email and Type=Snapshot renders `.mstrd-MacroTextBox--readonly` with the inner `.mstrd-TextAssistant-textbox` carrying contentEditable="false" - confirmed by switching Email<->Snapshot in the same open dialog and re-reading the class both times. A hidden `.mstrd-ScreenReaderText` sibling (position off-screen, 1x1px, NOT visually rendered) carries the string 'The administrator has defined a subject for this application.' - an unscoped `.innerText` read on the dialog picks this sr-only text up as if it were visible copy, which reads exactly like a real on-screen admin-lock disclaimer even though nothing renders it. The Note field (sibling `.mstrd-TextAssistant--multiline`, div[contenteditable=plaintext-only]) IS genuinely editable in both types.

## Re-confirms (this run's own earlier finding): a freshly created dashboard Snapshot subscription defaults Email Notification ON, with Email Subject + Note visible while it is on.

```text
playwright-cli click '[data-feature-id="library-subscription-type-select"]'; then click the Snapshot option node; then read button[role=switch] under the 'Email Notification' label's parent for aria-checked
```

Evidence: Create Subscription on DSH_SnapshotCapable dashboard, switched Type to Snapshot: Email Notification switch rendered checked (aria-checked=true, class ant-switch ant-switch-checked), Email Subject field visible with default text 'Your Latest Updates on {&ContentName}', Note field visible with placeholder 'Add a note (optional)'. Screenshot 003-dashboard-snapshot-email-notification-on.png. Dialog was Cancelled (not committed) to avoid an extra fixture.

## The Snapshot delivery type and its DELIVERY-section field labels (Email Notification, Email Subject, Schedule, Note) render as clean localized English strings in both the Subscriptions grid Type column, the Type filter checkbox list, and the Edit Subscription dialog - no raw i18n key (e.g. STR_xxx) or untranslated placeholder was observed anywhere in the dialog's innerText dump.

```text
playwright-cli --raw eval '() => { const d=document.querySelector(".mstrd-SubscriptionDialog"); const b=d.querySelector("[data-feature-id=library-subscription-type-select]"); return { typeLabel: (b.innerText||"").trim(), fullText: d.innerText.replace(/\s*\n\s*/g,"|") }; }'
```

Evidence: Library 26.08 (11.6.0800.01359), Subscriptions grid + Edit Subscription dialog for SUB_SnapshotNotifyOn_master on DSH_SnapshotCapable. Type filter dialog innerText included 'Snapshot' as a plain checkbox label alongside Personal View/History List/Cache/Alert/Mobile/Email/File/FTP/Print. Grid Type column showed 'Snapshot' text for 5 rows. Edit Subscription dialog full innerText: 'Type|Snapshot|...DELIVERY|Email Notification|Email Subject|...Schedule|every 5min|...Note|Date: {&Date}|Time: {&Time}|...'.

## In the Create Subscription dialog the **Email Subject is NOT always authorable**: when the administrator has defined an application-level subject, the field renders as `.mstrd-MacroTextBox--readonly` with `contenteditable="false"` + `aria-readonly="true"`, pre-filled with the app default (`Your Latest Updates on {&ContentName}`), and the label carries the tooltip "The administrator has defined a subject for this application." There is **no in-dialog override** — `Advanced Settings` (the `.mstrd-SubscriptionDialog-advancedButton` icon) opens a *replacement* panel containing only **Compression / Do not deliver after / Time Zone**, then `Back` restores the form with all entered state intact. The sibling `Note` field in the same dialog **is** editable (`contenteditable="plaintext-only"`), so "subject + note" fixtures can only guarantee the note.

```text
# detect the locked-subject state before trying to author one
playwright-cli --raw eval '() => ({ locked: !!document.querySelector(".mstrd-SubscriptionEmailSubjectInput .mstrd-MacroTextBox--readonly"), subject: document.querySelector(".mstrd-SubscriptionEmailSubjectInput .mstrd-TextAssistant-textbox").textContent })'
# => { locked: true, subject: "Your Latest Updates on {&ContentName}" }

# the Note textbox is the LAST .mstrd-SubscriptionForm-area and IS editable
playwright-cli --raw eval '() => { const a=[...document.querySelectorAll(".mstrd-SubscriptionForm-area")].pop(); const tb=a.querySelector(".mstrd-TextAssistant-textbox"); tb.focus(); return tb.getAttribute("contenteditable"); }'   # "plaintext-only"
playwright-cli type "Plain email subscription fixture - negative control."
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_PlainEmail), Library 26.08 on tec-l-1183620, default Library application

## The Email Subject field in the Create/Edit Subscription dialog's Snapshot delivery form is administratively read-only for dashboard content on this environment — it renders as `.mstrd-MacroTextBox--readonly` with `contenteditable="false"`, `aria-readonly="true"`, and a tooltip "The administrator has defined a subject for this application." A `playwright-cli fill()` on it silently times out ("element is not editable") rather than throwing an obvious blocked-field error. The default text `Your Latest Updates on {&ContentName}` cannot be overridden via the UI, and this does **not** change after a real click on the field (still `contenteditable="false"` post-click). The sibling **Note** field in the same DELIVERY column IS editable (`contenteditable="plaintext-only"`) and accepts `fill()` normally — so a toggle-preservation test that needs a user-entered value should use **Note**, not Email Subject, as its probe.

```text
playwright-cli --raw eval '() => { const el=document.querySelector(".mstrd-SubscriptionEmailSubjectInput .mstrd-TextAssistant-textbox"); return {contenteditable: el.getAttribute("contenteditable"), readonly: el.getAttribute("aria-readonly")}; }'
# => {contenteditable:"false", readonly:"true"} even with Email Notification ON and after a real click on the field
```

Evidence: BCIN-8194 scenario campaign_9d8b153a:master (check_eb744dcf/check_212eb0f7), Library 26.08 on tec-l-1183620, DSH_GrossRevenue dashboard subscription

## In the Subscriptions Edit dialog, the "suppression flag" concept some test plans reference has **no literal boolean field** in the REST subscription schema — it maps onto `delivery.email.sendContentAs === 'library_snapshot'` (the legacy pre-feature snapshot content format) vs any other value (e.g. `'data'` for a normal Email/Excel delivery). `delivery.notificationEnabled` is a **separate, unrelated** field (stayed `false` throughout a Snapshot→Email switch in this run) — do not conflate it with the suppression concept. The Type combobox lives in the dialog **header** next to Subscription Name (`role=combobox "Type"`, NOT inside CONTENT/RECIPIENTS/DELIVERY columns); clicking it opens a 2-item option list (Email / Snapshot). A bare `text=Email` locator is **ambiguous** on this page (10 strict-mode matches incl. grid cells, the "Email Notification" label, "Email Subject" label) — scope to `[data-feature-id='library-subscription-email-option']` instead. Switching Type from Snapshot to Email **immediately** re-renders the CONTENT column (Bookmark-only fields → Bookmark + Format + Range + Contents + Filter + File Name) even before Save fires. **Mailpit is a strong, screenshot-free oracle** for distinguishing snapshot-suppressed vs normal-email delivery: `GET /api/v1/message/{id}` on a `library_snapshot`-format delivery shows `Attachments:[]` (count 0, link-only "View in Browser" body), while a normal Email/Excel delivery shows a real attachment (e.g. `DSH_GrossRevenue.xlsx`, non-zero `Size`) — attachment presence/count is a reliable proxy for whether content-suppression is active.

```text
# Baseline (library_snapshot shape)
playwright-cli --raw eval '() => fetch("/MicroStrategyLibrary/api/subscriptions/<id>?fields=id,name,delivery,contents",{credentials:"include"}).then(r=>r.json())'
# => delivery.email.sendContentAs === "library_snapshot", contents[0].personalization has NO formatType key

# Switch Type: click the header combobox, then the scoped option (not text=Email)
playwright-cli click '<Type-combobox-ref>'
playwright-cli click "[data-feature-id='library-subscription-email-option']"
playwright-cli click "button:has-text('Save')"

# Oracle: sendContentAs left 'library_snapshot' + Mailpit attachment count flips from 0 to >0
curl -s "http://10.23.33.67:8025/api/v1/message/<msg-id>" | python3 -c "import sys,json;print(json.load(sys.stdin)['Attachments'])"
```

Evidence: BCIN-8194 scenario campaign_bdd581e0:master (check_ead3d676/check_14ba9422), Library 26.08 on tec-l-1183620, fixture SUB_SnapshotByFormat (subscription D35829F77046FEB6837DA69403A2D958)

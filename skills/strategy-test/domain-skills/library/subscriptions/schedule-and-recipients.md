**Purpose:** The Schedule picker and the recipient/location capsule comboboxes — the two hardest widgets in the dialog to actuate, and the FTP/File location paths that dead-end on a stock lab env.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [email-notification.md](email-notification.md), [grid-and-row-actions.md](grid-and-row-actions.md), [bursting.md](bursting.md), [snapshot-and-create.md](snapshot-and-create.md), [rest-api.md](rest-api.md), [delivery-oracles.md](delivery-oracles.md), [entry-points.md](entry-points.md), [alerts.md](alerts.md), [localization.md](localization.md)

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

# NOTE: if the schedule list is still open over the form, `playwright-cli press Escape` closes
# the LIST ONLY (seen on 26.08). But the list may already be closed after a pick, and then
# Escape closes the whole .mstrd-SubscriptionDialog (11.6.1200). Close it by clicking a dialog
# heading instead (see "Event schedules" below).
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_MigratedSnapshot, dashboard 8B00C5A16F49008BAFFC13B917D0E1AC, Library 26.08 tec-l-1183620; screenshots 005/006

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

## REFINEMENT of the SUB_PlainEmail entry ("The `To` field pre-seeds one `.mstrd-Capsule` for the current user's **default address** (`ai-admin-1`, `data-id` = the address id)"). On the document Subscribe dialog the pre-seeded capsule is the **USER**, not the address: its `data-id` is the *user* id (`22E4CFBBCD4EBFAB6562C89FEF296CE6`), while the address-level candidate `ai-admin-1-webmail` has a **different** id (`2DE9A031B64BD81CF82932A32F6E50AB`). Both chips render with an `ai-admin-1` prefix, so **label text cannot tell them apart — only `data-id` can**, and asserting "the webmail device is bound" off the seeded chip is wrong. Binding the address explicitly (type `webmail` → click the candidate → delete the user capsule) flips the stored recipient from a user reference to `{id:"2DE9A031…", name:"ai-admin-1-webmail", type:"personal_address", includeType:"TO"}`, which is the only shape that names the Webmail device (`8D6C107EBD0F46EDB4365991E812C055` → Mailpit) unambiguously. The Edit dialog then re-renders the chip with the literal text `ai-admin-1-webmail`, giving a **UI-only** device oracle that needs no `/api/users/{id}/addresses` hop.

```text
# distinguish the seeded USER capsule from the ADDRESS capsule by data-id, not by text
playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrd-RecipientComboBox .mstrd-Capsule")]
  .map(e=>({t:e.textContent.trim(), id:e.getAttribute("data-id")}))'
# seeded:  [{t:"Aai-admin-1",        id:"22E4CFBBCD4EBFAB6562C89FEF296CE6"}]   <- USER
# bound:   [{t:"ai-admin-1-webmail", id:"2DE9A031B64BD81CF82932A32F6E50AB"}]   <- ADDRESS (Webmail device)
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_DocumentContent), Library 26.08 on tec-l-1183620. Compared against the SUB_PlainEmail entry above.

## Creating a **File**-type subscription on a Dashboard: the default "Users" file-location radio's recipient combobox (placeholder "Add Recipients") returns `No User found` for every query tried (`ai-admin-1`, `admin`) in this env — no user appears provisioned with a file-delivery address, so this path is a dead end for a lightweight fixture. The working path is the **"Sub-folder"** radio: it reveals a `Subscription Device` combobox whose only option is `User selected location`, plus a free-text `Sub-folder` textbox (no validation observed — any string is accepted) and the existing `Schedule` picker under DELIVERY. Filling Sub-folder + picking any Schedule alone flips `Subscribe` from disabled to enabled with zero Recipients interaction — Location entirely substitutes for Recipients on this delivery mode.

```text
playwright-cli click "radio:has-text('Sub-folder')"
# reveals: combobox "Subscription Device" (only option: "User selected location") + textbox "Sub-folder"
playwright-cli click <Subscription-Device-combobox-ref>
playwright-cli click "option:has-text('User selected location')"
playwright-cli fill <Sub-folder-textbox-ref> "SomePath"
# then click the Schedule grid cell (no aria-ref rendered until clicked -- locate via
# screenshot + pixel mousemove/mousedown/mouseup on the visible "Schedule" input under DELIVERY column)
playwright-cli click <schedule-option-ref>   # e.g. "First of Month"
# => "Subscribe" button flips from [disabled] to enabled, no Recipients entry required
```

Evidence: BCIN-8194 scenario campaign_3e0513e4:master, Create Subscription dialog, Type=File, DSH_GrossRevenue on tec-l-1183620

## Switching subscription Type in the Edit dialog clears the Schedule field (Save stays disabled until Schedule is re-picked); Escape closes the WHOLE Edit Subscription dialog (not just an open sub-list), unlike the Type dropdown's Escape-only-closes-itself behavior documented for Create.

```text
playwright-cli --raw eval '() => document.querySelector("input[role=combobox]").value' // => "" right after switching Type, even though Schedule was previously set
# Escape while ANY part of Edit Subscription is open risks closing the whole dialog - avoid Escape here; use explicit clicks/other dismissals instead.
```

Evidence: Edit Subscription dialog on DSH_SnapshotCapable, subscription SUB_CMP11_TypeSwitch: switched Type Email->Snapshot, the Schedule combobox value was silently cleared to empty (verified via input.value===''), which kept the Save button disabled until the schedule was re-picked. A subsequent `playwright-cli press Escape` (intended to close only the schedule/type sub-list) instead closed the ENTIRE .mstrd-SubscriptionDialog, discarding all unsaved edits (Type/Email-Notification changes lost).

## Event schedules appear only after the picker's Event tab is clicked; close the list by clicking a dialog heading, never Escape

The Schedule picker has tabs `.mstrd-ScheduleComboBox-tab` ("Time Schedule (N)" / "Event Schedule (N)"). Event schedules (Books Closed, Load Metadata Event Schedule, On Database Load) render as `.mstrd-ScheduleComboBox-single-item` only after the Event tab is clicked, and the click re-renders the list, so query items after it. Once a schedule is picked the list may already be closed, and `press Escape` then closes the whole `.mstrd-SubscriptionDialog` with no POST sent. Click a dialog heading such as "DELIVERY" to close the list.

```bash
playwright-cli --raw eval '() => { [...document.querySelectorAll(".mstrd-ScheduleComboBox-tab")].find(e=>/Event Schedule/.test(e.innerText)).setAttribute("data-qa-evtab","1"); return 1 }'
playwright-cli click '[data-qa-evtab="1"]'; sleep 2
playwright-cli --raw eval '() => { [...document.querySelectorAll(".mstrd-ScheduleComboBox-single-item")].find(e=>e.offsetParent && e.innerText.trim()==="Books Closed").setAttribute("data-qa-schedopt","1"); return 1 }'
playwright-cli click '[data-qa-schedopt="1"]'
# close the list without Escape:
playwright-cli --raw eval '() => { [...document.querySelectorAll(".mstrd-SubscriptionDialog *")].find(e=>e.children.length===0 && e.textContent.trim()==="DELIVERY").setAttribute("data-qa-hdr","1"); return 1 }'
playwright-cli click '[data-qa-hdr="1"]'
```

Evidence: BCED-8036 / BCVE-11686 fix confirmation, u6btx, container 11.6.1200.0104, 2026-11-18 (Escape after picking a single schedule closed the whole Subscribe dialog; no subscription POST).

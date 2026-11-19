**Purpose:** Proving a subscription actually delivered. Run Now has no toast, so the only oracle is a recipient- and timestamp-scoped Mailpit delta — and one timing trap that confounds it.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [email-notification.md](email-notification.md), [schedule-and-recipients.md](schedule-and-recipients.md), [grid-and-row-actions.md](grid-and-row-actions.md), [bursting.md](bursting.md), [snapshot-and-create.md](snapshot-and-create.md), [rest-api.md](rest-api.md), [entry-points.md](entry-points.md), [alerts.md](alerts.md), [localization.md](localization.md)

## An Email-Notification toggle saved within ~10s of that subscription's own scheduled nextDelivery tick can still result in one notification email going out for that tick, even though the just-saved config has notSendEmail:true - suggests the imminent/in-flight scheduled delivery job may use a pre-edit snapshot of the subscription rather than re-reading the just-committed config. A Run Now click issued in the same narrow window is confounded with the schedule tick and cannot be used alone to prove the toggle is honoured; a clean re-test away from any schedule boundary is required to isolate the manual-trigger behavior.

```text
# Isolate manual Run Now from schedule-boundary collisions:
# 1) note the subscriptions schedules[0].nextDelivery from the last save's PUT payload (playwright-cli network --filter 'api/subscriptions' --request-body)
# 2) do not trust a Run Now click made within ~30s of nextDelivery as clean evidence either way
# 3) re-run Run Now well clear of nextDelivery (e.g. +90s) and re-check Mailpit to:<addr> scoped to that later window
```

Evidence: SUB_Snapshot_Steps1416 on DSH_SnapshotCapable (tec-l-1183620): edited Email Notification OFF and Saved at ~00:09:50Z (PUT confirmed notSendEmail:true, notificationEnabled:false, schedules[0].nextDelivery=2026-07-29T00:10:00Z - i.e. the every-5min schedule's own tick was due 10 seconds later). Clicked Run Now at 00:10:09Z. Mailpit delivered an email at 00:10:09.886Z with Snippet 'Subscription: SUB_Snapshot_Steps1416' despite the just-saved OFF state. A second, unambiguous re-test - Run Now at 00:11:47Z, >90s clear of any 5-minute schedule boundary - generated a fresh Ready snapshot with ZERO Mailpit messages, proving the manual Run Now path itself correctly honours the OFF flag once isolated from schedule-boundary timing.

## Routing a Library email subscription to a **specific delivery device** is done by picking a different *recipient*, not by any device combobox — the Create Subscription dialog has no device field at all. The `To` field pre-seeds one `.mstrd-Capsule` for the current user's **default** address (`ai-admin-1`, `data-id` = the address id); the Webmail-device address is a **separate** candidate named `<user>-webmail` that only appears after typing into `.mstrd-RecipientComboBox .mstrd-CapsuleComboBox-input`. Delete the default capsule (`.mstrd-Capsule[data-id=…] .mstrd-Capsule-delete`, `role=button`, needs a prior `hover` on the capsule) or the mail goes to both. Candidates render as `.mstrd-CapsuleComboBox-candidate[role=option]` inside `.mstrd-CapsuleComboBox-popup`; gate on the input's own `aria-expanded`, never on the popup rect.

```text
playwright-cli --raw eval '() => { document.querySelector(".mstrd-RecipientComboBox .mstrd-CapsuleComboBox-input").focus(); }'
playwright-cli type "webmail"
playwright-cli --raw eval '() => document.querySelector(".mstrd-RecipientComboBox .mstrd-CapsuleComboBox-input").getAttribute("aria-expanded")'  # "true"
playwright-cli click '.mstrd-CapsuleComboBox-candidate[role=option]'      # -> chip "ai-admin-1-webmail"
playwright-cli hover '.mstrd-RecipientComboBox .mstrd-Capsule[data-id="<defaultAddressId>"]'
playwright-cli click '.mstrd-RecipientComboBox .mstrd-Capsule[data-id="<defaultAddressId>"] .mstrd-Capsule-delete'
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_PlainEmail), Library 26.08 on tec-l-1183620

## Confirming a subscription actually routes to a **specific delivery device** (e.g. the Webmail device that feeds Mailpit) is a **two-hop** check, because the subscription record never names a device — it only names an address. Read `recipients[].addressId` off the subscription, then resolve that address through the cookie-bound `GET /api/users/{userId}/addresses` and compare its `deviceId`. For `ai-admin-1` on tec-l-1183620 there is exactly ONE address, `ai-admin-1-webmail` (`2DE9A031B64BD81CF82932A32F6E50AB`, value `ai-admin-1@microstrategy.com`, `isDefault:true`) and its `deviceId` is `8D6C107EBD0F46EDB4365991E812C055` = the Webmail device — so on this env **any** email subscription addressed to the user's default address already routes into Mailpit, and the "delete the default capsule, add the -webmail one" dance documented for SUB_PlainEmail is a no-op here.

```text
playwright-cli --raw eval 'async () => { const r=await fetch("/MicroStrategyLibrary/api/users/<userId>/addresses?_cb="+Date.now(),{credentials:"include"});
  const j=await r.json(); return (j.addresses||j).map(a=>({id:a.id,name:a.name,value:a.value,deviceId:a.deviceId,isDefault:a.isDefault})); }'
# => [{id:"2DE9A031B64BD81CF82932A32F6E50AB", name:"ai-admin-1-webmail",
#      value:"ai-admin-1@microstrategy.com", deviceId:"8D6C107EBD0F46EDB4365991E812C055", isDefault:true}]
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_MultiContent), Library 26.08 on tec-l-1183620

## Prove Snapshot delivery on an event schedule with grid Run Now and a new sidebar Snapshots row, without firing the event

For a Snapshot-type subscription on an event schedule, firing the event is env-wide. Run Now on the subscription's grid row (hover first) sends `POST api/v2/subscriptions/<id>/send` → 202, and within about 20 s a row named after the subscription appears in sidebar Snapshots with Status Ready; opening it shows the "Snapshot with data from <ts>" banner ([snapshot-and-create.md](snapshot-and-create.md)). A subscription wrongly saved as Email produces an email instead and no Snapshots row. The cheaper oracle is the Create request body (`formatType` null + `sendContentAs` `library_snapshot`; full encoding in [rest-api.md](rest-api.md)).

```bash
playwright-cli network --clear
playwright-cli hover "[role=row]:has-text('<name>')"; playwright-cli click "[role=row]:has-text('<name>') [role=button][aria-label='Run Now']"
playwright-cli network --filter 'subscriptions/'   # => POST …/api/v2/subscriptions/<id>/send => 202
playwright-cli click '[data-feature-id="library-sidebar-snapshots"]'; sleep 20
# oracle: a row whose Name equals the subscription name, Status "Ready"
```

Evidence: BCED-8036 / BCVE-11686 fix confirmation, u6btx, container 11.6.1200.0104, 2026-11-18 (TC-11, subscription "BCVE-11686 verify TC08-1": Snapshot, event schedule Books Closed).

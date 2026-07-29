**Purpose:** The subscription REST surface — split auth, the enum members the UI never shows, the single stored signal that makes a subscription a snapshot, and the class guard on PUT.
**Related:** [README.md](README.md), [create-and-edit-dialog.md](create-and-edit-dialog.md), [email-notification.md](email-notification.md), [schedule-and-recipients.md](schedule-and-recipients.md), [grid-and-row-actions.md](grid-and-row-actions.md), [bursting.md](bursting.md), [snapshot-and-create.md](snapshot-and-create.md), [delivery-oracles.md](delivery-oracles.md), [entry-points.md](entry-points.md), [alerts.md](alerts.md), [localization.md](localization.md)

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

## Library subscription REST is **split-auth**. `GET /api/subscriptions` and `GET /api/subscriptions/{id}` work **cookie-bound with no token header at all**, but any MUTATING call (`PUT`/`POST`/`DELETE`) returns `401 {"code":"ERR003","message":"Access token not provided"}`. The SPA keeps `X-MSTR-AuthToken` in memory only — it is NOT in `document.cookie` (HttpOnly), `localStorage` or `sessionStorage` — so capture it by hooking `XMLHttpRequest.prototype.setRequestHeader` plus `window.fetch` and then triggering ANY app-driven navigation (clicking a sidebar entry is enough). `PUT` additionally rejects a body without `multipleContents: true` with `400 {"code":"ERR010","message":"Subscription needs to set multiple contents field true."}` — even for a single-content subscription. A 401 here looks exactly like a session loss but is NOT one; do not spend a login attempt on it (the shared account locks after ~5 failed logins).

```text
# 1. install the hook, then make the SPA fire an API call so the header is observed
playwright-cli --raw eval '() => { window.__hdr={};
  const os=XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader=function(k,v){ if(/authtoken/i.test(k)) window.__hdr[k]=v; return os.apply(this,arguments); };
  const of=window.fetch;
  window.fetch=function(i,init){ const hs=(init&&init.headers)||{};
    if(hs&&hs.forEach) hs.forEach((v,k)=>{ if(/authtoken/i.test(k)) window.__hdr[k]=v; });
    else Object.keys(hs).forEach(k=>{ if(/authtoken/i.test(k)) window.__hdr[k]=hs[k]; });
    return of.apply(this,arguments); };
  return {installed:true}; }'
playwright-cli click '[data-feature-id="library-sidebar-bookmarks"]'
playwright-cli --raw eval '() => window.__hdr'      # => { "X-MSTR-AuthToken": "aruall48o66dsde4ju80a2228p" }

# 2. mutating call needs the token header AND multipleContents:true
#    headers: X-MSTR-ProjectID, X-MSTR-AuthToken, Content-Type: application/json
#    body:    { name, multipleContents:true, allowDeliveryChanges, allowPersonalizationChanges,
#               allowUnsubscribe, sendNow:false, owner:{id}, schedules:[{id}],
#               contents:[{id,type,personalization}], recipients:[{id,type,includeType}], delivery:{...} }
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_SnapshotByFormat), Library 26.08 on tec-l-1183620

## There is **no `SNAPSHOT` member of `EnumContentFormatType`** — a snapshot subscription is NOT recorded as a content `formatType`. The accepted enum is `[STREAMING, MSTR, VIEW, CSV, SWF_HTML, HTML, PHONE, PDF, EXCEL, IMAGE, SWF_MHT, PLAIN_TEXT, EDITABLE, TABLET, JSON, EXPORT_FLASH, INTERACTIVE]`. The snapshot content format lives at **`delivery.email.sendContentAs === "library_snapshot"`** on an otherwise ordinary `delivery.mode:"EMAIL"` record, and the content's `personalization` then carries **no `formatType` at all** (`{compressed:false, formatMode:"ALL_PAGES", viewMode:"BOTH", contentModes:["bookmark"], bookmarkIds:[…]}`). 100 pre-feature records in the Tutorial project (oldest 2025-04-16) match this shape exactly. Library 26.08 **relabels** such EMAIL records as Type `Snapshot` in My Subscriptions and opens them in the editor with `Type = Snapshot` — i.e. detection is by stored format, not by a new delivery mode.

```text
# Enumerate the real enum by sending a deliberately invalid value — the 400 lists every member
# {"code":"ERR006","message":"Cannot deserialize value of type `EnumContentFormatType` from String
#  \"SNAPSHOT\": not one of the values accepted for Enum class: [STREAMING, MSTR, VIEW, CSV, …]"}

# Legacy (pre-26.08) snapshot subscription shape — author it with a PUT:
#   delivery: { mode:"EMAIL", contactSecurity:false, notificationEnabled:false,
#               email:{ subject, sendContentAs:"library_snapshot", overwriteOlderVersion:false } }
#   contents[0].personalization: { compressed:false, formatMode:"ALL_PAGES", viewMode:"BOTH",
#                                  contentModes:["bookmark"], bookmarkIds:[…] }   # NO formatType
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_SnapshotByFormat), Library 26.08 on tec-l-1183620

## A Library subscription is a "snapshot" by exactly **ONE** stored signal, even though the dialog-open detector *looks* like it has two paths. The shipped reducer computes `ac = delivery.mode==="EMAIL" && delivery.email.sendContentAs==="library_snapshot"`, then `aD = contents[0].personalization.formatType ?? (ac ? Snapshot : undefined)`, then `isSnapshotType = mode==="EMAIL" && (aD===Snapshot || ac)`. The first disjunct is **unreachable for stored data**: `formatType==="SNAPSHOT"` exists only in the **client** enum (`ac.Snapshot="SNAPSHOT"`) and is destroyed on every write path — (1) the client pre-save normalizer nulls `formatType`/`exportToPdfSettings`/`exportToExcelSettings` and sets `sendContentAs="library_snapshot"`; (2) the **server** `EnumContentFormatType` has no `SNAPSHOT` member and 400s on it; (3) the server **silently strips** any `personalization.formatType` from **both POST and PUT** whenever `delivery.email.sendContentAs==="library_snapshot"`. So `aD===Snapshot` is only ever reached through the `ac` fallback. **Consequence for fixtures:** "snapshot by content format" and "snapshot by send-content setting" **cannot be built as two distinct stored records** on 26.08 — they collapse to one shape. The only counter-example is legacy metadata: **6 records in Tutorial dated 2025-05-26** carry BOTH `sendContentAs:"library_snapshot"` AND `personalization.formatType:"PDF"` (and no `contentModes`), proving an older build wrote the dual shape 26.08 now normalizes away. A mirror rule makes those records fragile: the client resets `sendContentAs` from `library_snapshot` back to `"data"` when a `formatType` is present, so **re-saving one of the 6 through the UI silently de-snapshots it**.

```text
# Shipped detection logic (dossier-main.*.js, OPEN_SUBSCRIPTION_DIALOG), de-minified:
#   ac = delivery.mode === Email && delivery.email.sendContentAs === "library_snapshot"
#   aD = contents[0].personalization.formatType ?? (ac ? FormatType.Snapshot : undefined)
#   isSnapshotType = mode === Email && (aD === FormatType.Snapshot || ac)
#
# Pre-save normalizer in the same bundle (BOTH directions):
#   if (uiFormatType === FormatType.Snapshot) {
#       personalization.exportToPdfSettings = null;
#       personalization.exportToExcelSettings = null;
#       personalization.formatType = null;
#       delivery.email.sendContentAs = "library_snapshot";
#   }
#   if (personalization.formatType && delivery.email.sendContentAs === "library_snapshot")
#       delivery.email.sendContentAs = "data";     // silently de-snapshots

# Server-side strip — PROVEN: POST with BOTH fields returns 201 but drops formatType
#   body.contents[0].personalization = {compressed:false, formatMode:"ALL_PAGES",
#                                       viewMode:"BOTH", formatType:"PDF"}
#   body.delivery.email.sendContentAs = "library_snapshot"
# => 201, stored pers = {compressed:false, formatMode:"CURRENT_PAGE", viewMode:"BOTH"}   # formatType GONE

# Enumerate the client-side sendContentAs enum straight out of the bundle:
playwright-cli --raw eval 'async () => { const u=[...document.querySelectorAll("script[src]")]
  .map(s=>s.src).find(s=>/dossier-main/.test(s));
  const t=await (await fetch(u,{credentials:"include"})).text();
  return [...t.matchAll(/.{300}LibrarySnapshot.{300}/g)].map(m=>m[0]); }'
# => none | data | data_and_history_list | data_and_link_and_history_list |
#    link_and_history_list | library_snapshot        <-- library_snapshot is the ONLY snapshot value

# Find the 6 real legacy dual-shape records still in Tutorial:
#   GET /api/subscriptions?limit=500&project_id=<P>   (cookie-bound, no token needed)
#   filter: delivery.email.sendContentAs==="library_snapshot" && contents[0].personalization.formatType
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_SnapshotLegacySendContent), Library 26.08 on tec-l-1183620. De-minified out of the shipped SPA bundle `dossier-main.d7cb4d2474ab27ac.js` (OPEN_SUBSCRIPTION_DIALOG reducer + pre-save normalizer), then confirmed against live POST/PUT responses.

## `PUT /api/subscriptions/{id}` enforces a **"normal vs library subscription" class guard** that is keyed on `contents[0].personalization.contentModes`, NOT on the delivery mode or on `sendContentAs`. Dropping `contentModes:["bookmark"]` (+ `bookmarkIds`) from the personalization of an existing bookmark-backed subscription fails with `400 {"code":"ERR006","message":"Not allowed to update between normal subscription and library subscription."}` even when every other field is legal. The identical PUT that **keeps** `contentModes` succeeds with 200. The message reads like a delivery-mode complaint and sends you hunting in `delivery.*`, which is the wrong half of the body. Practical rule for REST-authored subscription fixtures: build the PUT body by round-tripping the live `GET /api/subscriptions/{id}` and mutating only the field you actually want — never hand-assemble `personalization` from scratch. Also note two shape rewrites the server performs on PUT: sending a recipient as `{id:<userId>, type:"user", addressId:<addr>}` is stored back as `{id:<addr>, type:"personal_address"}`; send `{id:<userId>, type:"user", includeType:"TO"}` with **no** `addressId` to keep a real `type:"user"` recipient (the server then resolves the user's `isDefault:true` address, e.g. the Webmail address that routes into Mailpit).

```text
# WRONG - 400 ERR006 "Not allowed to update between normal subscription and library subscription."
#   contents[0].personalization = {compressed:false, formatMode:"ALL_PAGES", viewMode:"BOTH", formatType:"PDF"}
#   (contentModes / bookmarkIds dropped)

# RIGHT - round-trip the live record, mutate one field, keep contentModes
playwright-cli --raw eval 'async () => {
  const P="<projectId>", ID="<subscriptionId>";
  const cur = await (await fetch("/MicroStrategyLibrary/api/subscriptions/"+ID+"?project_id="+P+"&_cb="+Date.now(),
    {credentials:"include", headers:{"X-MSTR-ProjectID":P}})).json();
  const body = JSON.parse(JSON.stringify(cur));
  delete body.id; delete body.dateCreated; delete body.dateModified; delete body.editable;
  body.multipleContents = true; body.sendNow = false;
  body.schedules  = body.schedules.map(s=>({id:s.id}));
  body.contents   = body.contents.map(c=>({id:c.id, type:c.type, personalization:c.personalization}));
  body.recipients = [{id:"<userId>", type:"user", includeType:"TO"}];   // no addressId => stays type:"user"
  body.delivery.email.sendContentAs = "library_snapshot";               // the ONE field being changed
  const r = await fetch("/MicroStrategyLibrary/api/subscriptions/"+ID+"?project_id="+P, {method:"PUT",
    credentials:"include", headers:{"X-MSTR-ProjectID":P,
      "X-MSTR-AuthToken":window.__hdr["X-MSTR-AuthToken"], "Content-Type":"application/json"},
    body: JSON.stringify(body)});
  return {status:r.status}; }'      # => 200
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_SnapshotLegacySendContent), Library 26.08 on tec-l-1183620. Two PUTs against the same subscription id 86A9CA8DFD46D87D1D8D4497C8380D41 that differed ONLY in whether personalization.contentModes was retained.

## **`multipleContents` is NOT an oracle for "this subscription carries more than one content."** Every Library subscription in the Tutorial project — including all five single-content BCIN-8194 fixtures (`SUB_Alert`, `SUB_PlainEmail`, `SUB_RPT_GrossRevenue_OnDemand`, `SUB_SnapshotByFormat`, `SUB_SnapshotLegacySendContent`) — stores `multipleContents: true` with `contents.length === 1`. The flag is a request-shape switch (a `PUT` without it 400s `ERR010`), not a cardinality fact. Use **`contents.length`** for the API oracle. The two UI oracles for a genuinely multi-content record are: (1) the Subscriptions grid **Content cell renders `<firstContentName>+N more`** (observed `RPT_GrossRevenue+1 more`), and (2) the re-opened Edit dialog renders a **CONTENT section with one row per content**, each with its own format label (`RPT_GrossRevenue / Excel`, `DSH_GrossRevenue / Excel`). Note the multi-content Edit dialog root is `.mstrd-SubscriptionDialog` — **not** the `.mstrd-SubscriptionEditDialog` used by alerts.

```text
# UI oracle 1 - grid cell
playwright-cli --raw eval '() => [...document.querySelectorAll("[role=row]")].filter(e=>e.offsetHeight>0 && /SUB_MultiContent/.test(e.textContent))
  .map(r=>[...r.querySelectorAll("[role=gridcell]")].map(c=>c.textContent.trim()).join(" | "))'
# => ["SUB_MultiContent | RPT_GrossRevenue+1 more | Email | First of Month | 08/01/2026 8:00 AM | "]

# UI oracle 2 - Edit dialog CONTENT list (hover row, then click the [role=button] Edit)
playwright-cli --raw eval '() => [...document.querySelector(".mstrd-SubscriptionDialog")
  .querySelectorAll("[class*=SubscriptionContentSettings-name]")].filter(e=>e.offsetHeight>0).map(e=>e.textContent.trim())'
# => ["RPT_GrossRevenue","DSH_GrossRevenue"]
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_MultiContent), Library 26.08 on tec-l-1183620. GET /api/subscriptions?limit=500 over 236 Tutorial records.

## A bookmark-backed library-snapshot subscription (`personalization.contentModes:["bookmark"]`) CANNOT be converted away from Snapshot in place via `PUT /api/subscriptions/{id}` through any body shape tried — this is a stronger, more specific result than the previously-documented "dropping contentModes fails with ERR006" finding. (1) Keeping `contentModes:["bookmark"]` and only changing `delivery.email.sendContentAs` from `"library_snapshot"` to `"data"` → `400 ERR006 "Library subscription only supports exporting all pages or pages and chapters combination"` (a misleading message — formatMode was already `ALL_PAGES`; the real gate is that a bookmark-content record must keep `sendContentAs==="library_snapshot"`). (2) Dropping `contentModes`/`bookmarkIds` entirely and adding `personalization.formatType:"PDF"` (attempting a full normal-subscription conversion) → `400 ERR006 "Not allowed to update between normal subscription and library subscription."` (confirms the class guard is unconditional, not just a "you forgot contentModes" foot-gun). Practical consequence: there is no REST recipe to legitimately flip a bookmark-based Snapshot subscription's Type to Email in place — a negative-fallback test for the Snapshot discriminator must use a **different, non-bookmark** subscription record (e.g. any pre-existing plain-Email subscription with `sendContentAs:"data"`) rather than attempting to mutate a real Snapshot fixture, both because it's server-blocked and because it risks corrupting a shared fixture other scenarios still depend on.

```text
# Both attempts 400 — the record's class is immutable via PUT once bookmark-backed:
# attempt 1 (keep contentModes, flip sendContentAs only):
#   -> 400 ERR006 "Library subscription only supports exporting all pages or pages and chapters combination"
# attempt 2 (drop contentModes, add formatType, flip sendContentAs):
#   -> 400 ERR006 "Not allowed to update between normal subscription and library subscription."
# Negative-fallback control instead: find any EMAIL sub with sendContentAs !== "library_snapshot"
#   GET /api/subscriptions?limit=500&project_id=<P>, filter delivery.mode==="EMAIL" && sendContentAs!=="library_snapshot"
# -> confirmed such a record (SUB_PlainEmail, sendContentAs="data") reads "Email" in the Library list
#    and "Email (Library)" in Workstation's Subscription Monitor Type column -- never "Snapshot".
```

Evidence: BCIN-8194 campaign_74b986fd:master check_9f5350af, Library 26.08 on tec-l-1183620. Two live PUTs against subscription id D35829F77046FEB6837DA69403A2D958 (SUB_SnapshotByFormat, bookmark-backed).

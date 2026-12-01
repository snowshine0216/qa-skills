**Purpose:** Waits that `playwright-cli`'s built-in navigation wait misses — async post-mount state, virtualized list hydration, progress indicators.
**Related:** [./screenshots.md](./screenshots.md), [./dropdowns.md](./dropdowns.md), [./uploads.md](./uploads.md)

> **Non-negotiables:** No REST/`fetch()` without explicit user confirmation. Never `click <x> <y>` (raw-coordinate click crashes the CLI). Pace browser actions 2–4s apart.
## A 'no healthy upstream' 503 lasting ~10 min on tec-l-1183620 is almost always the env's ~daily Helm auto-upgrade rolling the whole namespace — NOT concurrent test load.

```text
// Escalation beyond the standard single-retry recipe when 'no healthy upstream' does not clear after 8-10s:
// 1. Retry with increasing backoff (10s, 15s, 20s, 30s...) up to ~2 min
// 2. Rule out session-pinning: playwright-cli cookie-delete library-ingress (sticky-session cookie); if still 503, playwright-cli cookie-clear
// 3. Rule out browser-process/connection-pool staleness: playwright-cli -s=<session> close; playwright-cli -s=<session> open (fresh pid) -- if a BRAND NEW browser process still gets immediate 503 on the FIRST request, it is a genuine server-side outage, not a client-side pinning/pooling artifact
// 4. Keep retrying with ~45-60s waits; expect eventual auto-redirect to /auth/ui/loginPage on recovery -- re-run the full login flow, do not assume the pre-outage session/page state survived
```

Evidence: ORCHESTRATOR CORRECTION (supersedes this lane's inference). Direct k3s evidence at 2026-07-17 08:50: every pod in ns microstrategy suddenly ~7-8 min old, iserver-0 at Init:5/6, and NEW image tags rolling in (web-dossier 11.6.0800.00586 -> .00662, iserver .00165 -> .00185, biweb .00167 -> .00177). Gateway 503'd on EVERY route including unrelated GET /api/folders and /api/status (5/5 curl probes), i.e. it was namespace-wide and independent of any browser session or lane count. Recovery took ~10 min total and required no user action.
## Do NOT gate a wait on a bare textContent match for 'Loading Data...' in the Library report editor. The string survives in the DOM in TWO places that are never visible: a hidden node retained under .mstrmojo-Editor-content, and inside <script> bundle text. A naive [...document.querySelectorAll('*')].some(e => /Loading Data/.test(e.textContent)) therefore returns true forever and burns the full poll budget on a report that is idle (and, for a 'Data Retrieval Paused' report, will never load at all). Always gate on VISIBILITY (getBoundingClientRect + offsetParent), and remember paused reports never emit a load at all.

```text
// WRONG - true forever (matches a hidden node AND <script> text)
[...document.querySelectorAll('*')].some(e => /Loading Data/.test(e.textContent||''));

// RIGHT - require the node to actually be rendered
const loading = [...document.querySelectorAll('*')]
  .filter(e => e.children.length === 0 && /Loading Data/.test(e.textContent||''))
  .some(n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !!n.offsetParent; });
// hidden hit resolves to: { visible:false, w:0, h:0, offsetParent:false, hostCls:'mstrmojo-Editor-content' }
```

Evidence: an earlier run Stage-5 — polled 60s for a 'Loading Data...' that had already finished; Library 26.07 report editor
## The bare `playwright-cli dblclick` subcommand CRASHES the CLI with an unhandled Node.js error (stack trace ending 'Node.js v25.8.1') and does not actuate the double-click. A double-click on a mstrmojo folder row must instead be synthesised as two rapid mousedown/mouseup pairs at a mousemove-positioned pointer, with no sleep between the two pairs (a sleep between them degrades into two single clicks). This is the working path for entering a folder in the Save As browse list.

```text
# BROKEN: playwright-cli dblclick   -> Node.js crash, no actuation
# WORKING: real-pointer double-click = mousemove once, then two mousedown/mouseup pairs back-to-back
playwright-cli mousemove "$X" "$Y"
sleep 1
playwright-cli mousedown; playwright-cli mouseup
playwright-cli mousedown; playwright-cli mouseup   # no sleep between pairs
sleep 4
```

Evidence: an earlier run Stage-5 object creation (RPT_ColMetricMultiRowAttr), playwright-cli on Node.js v25.8.1
## A CLOSED mstrd-DropDown menubar menu keeps its items in the DOM with a NON-ZERO getBoundingClientRect — only getComputedStyle(el).visibility flips to 'hidden'. A rect-based visibility gate therefore reports the closed File menu as visible, and a real-pointer click at the item's centre lands on a hidden element and silently does nothing (no error, no dialog). document.elementFromPoint at that spot returns an unrelated element (e.g. class 'title'), which is the tell. Gate menubar clicks on getComputedStyle(item).visibility === 'visible' AND elementFromPoint returning the item itself, immediately before clicking — the menu can close between an earlier probe and the click.

```text
# gate IMMEDIATELY before the click; re-open and re-probe if hidden
playwright-cli --raw eval '() => { const sa=document.querySelector(".mnu-saveAs"); const r=sa.getBoundingClientRect(); const cx=Math.round(r.x+r.width/2), cy=Math.round(r.y+r.height/2); const top=document.elementFromPoint(cx,cy); return { vis:getComputedStyle(sa).visibility, cx, cy, hitOk: sa===top||sa.contains(top) }; }'
# only if vis==="visible" && hitOk: playwright-cli mousemove <cx> <cy>; mousedown; mouseup
```

Evidence: an earlier run Stage-5 object creation (BaseReport report editor, File > Save As)
## mstrmojo context menus in the Library dashboard editor do NOT close on Escape, nor on a synthetic document mousedown/mouseup. A stale open menu silently poisons every later menu probe: a generic visible-[class*=Menu] query returns the OLD menu's innerText, so the next menu reads as 'already open' with the wrong contents and no error. Always assert the open-menu count is 0 before opening a new menu; reload the /edit URL to clear a stuck one.

```text
# GATE before probing any new menu — assert nothing is already open
playwright-cli --raw eval '() => ({openMenus: [...document.querySelectorAll(".mstrmojo-ui-Menu")].filter(e=>{const r=e.getBoundingClientRect(); return r.width>10&&r.height>10;}).length})'
# => must be 0. If >0, Escape will NOT help; reload instead:
playwright-cli goto "$DASHBOARD_EDIT_URL"   # then re-poll for .ag-root and openMenus===0

# The hover-only kebab needs hover + JS click in separate calls; a plain
# `playwright-cli click '[aria-label="Visualization Options"]'` races the hover state
# and fails with 'waiting for locator':
playwright-cli hover ".ag-root"
playwright-cli --raw eval '() => { const b=[...document.querySelectorAll("[aria-label=\"Visualization Options\"]")].filter(e=>e.offsetHeight>0); if(!b.length) return {err:"kebab not visible"}; b[0].click(); return {clicked:true}; }'
```

Evidence: an earlier run Stage 6, Library 26.07 dashboard editor. After right-clicking a grid column-group header, `playwright-cli press Escape` and a synthetic document-level mousedown/mouseup both left the menu open (probe: visible .mstrmojo-ui-Menu count stayed 1). Three subsequent probes of a DIFFERENT menu ('Visualization Options') all returned the STALE group-header menu's text verbatim, which reads as a plausible-but-wrong answer. A single goto-reload of the /edit URL cleared it (openMenus=0) and the same probe then returned the real, entirely different Visualization Options menu.
## playwright-cli keyboard verb is `press <key>`, NOT `key <key>`. An invalid verb prints the usage block instead of acting, so the keystroke silently never fires; chained with `2>/dev/null || true` it is completely invisible and the next step operates on an un-dismissed overlay.

```text
playwright-cli press Escape        # CORRECT
# playwright-cli key Escape        # WRONG - prints usage, presses nothing
# Never mask a keyboard/nav verb with `2>/dev/null || true` - that hides the usage dump.
```

Evidence: an earlier run scenario-17 lane qa-an earlier run-w4: `playwright-cli key Escape` printed the full usage/help text and did NOT press Escape. The intended verb is `press`.
## The FIRST symptom of a namespace-level 503 on this lab is an authenticated-looking 'Access Denied - You don't have the required permissions to access Strategy Workstation' page, NOT a gateway error. It reads exactly like a privilege/ACL failure and invites a wrong root cause. Hard-reload before concluding anything: the same URL then returns a bare 'no healthy upstream' body. Recovery is two-staged - the gateway comes back first, and BI Web still reports 'There are no projects connected to this web server.' for another minute or two while the I-Server reconnects.

```text
# Do NOT conclude 'privilege problem' from this page while signed in as an admin:
#   "Access Denied  You don't have the required permissions to access Strategy Workstation."
# A hash-only goto will NOT re-fetch the SPA. Force a real reload with a cache-busting query:
playwright-cli goto "https://<host>/MicroStrategyLibrary/apps/workstation/?r=1#/users"
playwright-cli --raw eval '() => /no healthy upstream/.test(document.body.innerText||"")'   # => true means OUTAGE, not privileges

# Two-stage recovery poll (gateway first, then I-Server project reconnect):
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb"
playwright-cli --raw eval '() => ({t:document.title, np:/no projects connected/i.test(document.body.innerText||"")})'
# np:true  -> I-Server still reconnecting, keep polling every 45s
# np:false -> fully recovered; expect to be LOGGED OUT and re-run the login flow
```

Evidence: an earlier run unit USR_NoMidLevelPerm, ~09:10Z. Sequence observed verbatim: Workstation 'Access Denied ...' while signed in as administrator -> hard reload -> 'no healthy upstream' -> 5 x 30s polls to gateway recovery -> BI Web 'There are no projects connected to this web server.' -> 2 x 45s polls -> projects listed. Session was logged out by the outage. Screenshot 002-access-denied-after-save-route.png.
## Several strategy-test snippets capture a pixel pair into ONE shell variable and then splat it, e.g. `C=$(... return cx+" "+cy)` followed by `playwright-cli mousemove $C`. That recipe is bash-only. zsh (the Claude Code Bash tool's shell) does NOT word-split unquoted parameter expansions, so the whole 'X Y' string is passed as argv[0] and playwright-cli dies with an UNHANDLED Node stack trace ending 'Node.js v25.8.1' - not a clean CLI error - which is easy to misread as the CLI crash already documented for `dblclick`. Capture the two coordinates into two separate variables (portable), or use ${=C} in zsh.

```text
# BROKEN under zsh - no word splitting; observed verbatim:
#   Error: error: 'x' argument: expected number, received '1530 168'
#          error: 'y' argument: expected number, received 'undefined'
#   ... unhandled at SocketConnectionClient._onMessage ... Node.js v25.8.1
# C=$(playwright-cli --raw eval '() => {const r=e.getBoundingClientRect(); return Math.round(r.x)+" "+Math.round(r.y)}' | tail -1 | tr -d '"')
# playwright-cli mousemove $C

# PORTABLE (bash AND zsh) - one eval per coordinate, quote each arg:
CX=$(playwright-cli --raw eval '() => {const e=document.querySelector(SEL); const r=e.getBoundingClientRect(); return Math.round(r.x+r.width/2);}' | tail -1 | tr -d '"')
CY=$(playwright-cli --raw eval '() => {const e=document.querySelector(SEL); const r=e.getBoundingClientRect(); return Math.round(r.y+r.height/2);}' | tail -1 | tr -d '"')
playwright-cli mousemove "$CX" "$CY"; sleep 1; playwright-cli mousedown; sleep 1; playwright-cli mouseup
```

Evidence: an earlier run run 20260728T100433Z-e4466533, unit RPT_Subscribable; Claude Code Bash tool runs zsh; playwright-cli v1.60 on Node v25.8.1
## playwright-cli's documented `click <target> --modifiers <key>` option CRASHES the CLI with an unhandled Node.js error (stack ending 'Node.js v25.8.1') and never actuates the click - in BOTH the space form (--modifiers Control) and the equals form (--modifiers=Control). Masking it with `2>&1 | tail` makes it look like a normal no-op. A modifier-click must be composed from the separate keyboard verbs instead.

```text
# BROKEN - unhandled Node stack trace, no click:
#   playwright-cli click f1e757 --modifiers Control
#   playwright-cli click f1e757 --modifiers=Control

# WORKING - compose it from keydown/keyup around a plain click
playwright-cli keydown Control
sleep 1
playwright-cli click f1e757
sleep 1
playwright-cli keyup Control
# verify the multi-select landed, e.g. two tree rows now carry class 'selected'
```

Evidence: run 20260728T100433Z-e4466533, unit DOC_Subscribable; playwright-cli v1.60 on Node v25.8.1
## An UNSCOPED leaf-text scan for a confirmation string on a Library page dumps the inline bootstrap <script> into your output. document.querySelectorAll('*') includes SCRIPT nodes, and a SCRIPT with no element children satisfies the usual children.length===0 leaf filter, so its entire body is returned as 'leaf text'. Probing for the post-Subscribe toast with /subscri/i returned the real toast plus a single SCRIPT leaf carrying the whole dossierConfig blob - 453.7KB, over the tool-output cap, spilled to a file and burning the step. Worse, that same script body begins iSession = "<session token>", so a broad textContent probe LEAKS a live session token into run logs and transcripts, which strategy-test forbids storing anywhere under skills/. This is the same family as the 'Loading Data...' matches-script-text trap already documented here, but the failure mode is budget + secret exposure rather than a wait that never resolves. Always scope the scan to a container and exclude SCRIPT/STYLE, and cap the returned string length.

```text
# WRONG - matches the inline bootstrap SCRIPT leaf (contains iSession token + dossierConfig; ~450KB)
# playwright-cli --raw eval '() => [...document.querySelectorAll("*")].filter(e=>e.children.length===0 && /subscri/i.test(e.textContent||"")).map(e=>e.textContent.trim())'

# RIGHT - exclude non-rendered tags, require the node to be visible, and cap the slice
playwright-cli --raw eval '() => [...document.querySelectorAll("body *")]
  .filter(e => e.children.length===0
            && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.tagName)
            && e.offsetParent
            && /subscri/i.test(e.textContent||""))
  .map(e => e.textContent.trim().slice(0,120))'
# => ["Subscribe to Dashboard", "You've successfully subscribed to this dashboard."]

# Rule of thumb: any `querySelectorAll("*")` + textContent regex needs BOTH a tag exclusion
# and a .slice() cap, or one SCRIPT node silently becomes the whole answer.
```

Evidence: run 20260728T100433Z-e4466533, unit SUB_SnapshotNotificationSuppressed, Library 26.08 tec-l-1183620; a post-Subscribe confirmation probe returned 453.7KB and had to be spilled to a tool-results file
## The env's periodic namespace-wide 503 outage (already documented) can escalate past the in-dialog transient-error-banner stage into a full-page 'Configuration Error / Intelligence Server is not connected' interstitial that tears down the open Subscription dialog entirely, losing all in-progress edits - this is a stronger/later symptom than the already-documented Access-Denied-then-no-healthy-upstream Workstation sequence, seen here on Library instead.

```text
playwright-cli --raw eval '() => document.body.innerText.includes("Intelligence Server is not connected")'  // true => same-class outage as the documented no-healthy-upstream event; poll with backoff (10s,15s,20s,30s...) rather than reload/re-login immediately
```

Evidence: While editing SUB_CMP11_TypeSwitch (switching Type Email->Snapshot, toggling Email Notification off, re-picking Schedule), network log showed a burst of 503s on api/objects/.../properties, api/subscriptions/recipients/results, api/v2/applications/..., api/schedules/results, api/v2/dossiers/.../definition. The Edit Subscription dialog then closed itself and the whole app rendered a full-page 'Configuration Error: The Intelligence Server is not connected. To connect, go to Library Admin page.' interstitial (button 'Library Admin page'), replacing the SPA entirely.
## Session setup — viewport resize

On a headless or minimised display, the shared session's viewport height may be as low as 44 px. Every `click` will fail with "element intercepts pointer events" from the navbar because all elements cluster at y < 50. Run this immediately after the [named-session](./named-session.md) bootstrap:

```bash
playwright-cli resize 1400 900
sleep 0.5
```

**Gotcha:** The bootstrap output and page title look normal — the symptom is a flood of "intercepts pointer events" errors, not a load failure.

**Library authoring requires 1680×1050** (confirmed: report-editor and dashboard-editor panel-width math is conserved against a 1680px-wide viewport — see [`../domain-skills/library/report-editor.md`](../domain-skills/library/report-editor.md)). Use `playwright-cli resize 1680 1050` before any Library authoring scenario.

## Default wait

```bash
playwright-cli goto <url>
# internal navigation wait covers document load, but not all async content
```

The verb is `goto`; there is no `navigate`. A wrong verb exits 1 and leaves the page on the PREVIOUS object, and behind a pipe or `>/dev/null` the run keeps testing that residue and can record a false pass. After every `goto`, prove the page changed before asserting anything. `location.href` goes green the instant the URL changes; in Library consumption mode a stricter gate is `document.title`, which reads `"<dashboard> | <chapter> | <page>"` once the new page renders. Poll it until it names the intended page. (This holds after a full `goto` only; in-editor page switches leave the title stale, see below.)

```bash
playwright-cli goto "$URL"
for i in $(seq 1 20); do
  T=$(playwright-cli --raw eval '() => document.title')
  case "$T" in *"$EXPECTED_DASHBOARD"*) break ;; esac
  sleep 1
done
```

## When the built-in wait is not enough

- **Virtualized lists** render in stages — initial snapshot may show 0 options even though the list is populating. Poll: take a snapshot → if zero, wait 500ms → re-snapshot → repeat up to **10 times** (5s total). After 10 retries, report blocked.
- **Progress indicators** (e.g. long report runs, import previews) — wait for the indicator to disappear. playwright-cli has no built-in poll loop; implement as:
  ```bash
  for i in $(seq 1 20); do
    result=$(playwright-cli eval "() => !document.querySelector('.mstr-progress-bar, .loading-indicator')")
    [ "$result" = "true" ] && break
    sleep 1
  done
  # After 20 iterations (~20s), report blocked if still loading
  ```
- **Banner render** after navigating to `/app/config/<id>` — session redirect adds a detour through `/auth/ui/loginPage`. Wait for the banner selector rather than a fixed timeout:
  ```bash
  playwright-cli eval "() => !!document.querySelector('div.mstrd-SystemStatusBar')"
  ```

## Library dashboard editor — pacing, navigation, and transient alerts

- **Pace browser actions 2–4s apart** in the mstrmojo dashboard editor. Over-driving triggers server `500` / `Document model load timeout` / transient `no healthy upstream` (Envoy/Istio) errors and a `This session may have timed out…` Alert. A "broken dashboard" is often just over-driving — retry once on these.
- **The `This session may have timed out or the connection is down` Alert is usually a transient over-drive symptom, NOT a real auth/session loss.** Recovery: click its `OK` button (`.mstrmojo-Button` text `OK`), wait ~8–10s, then re-probe widget inventory + `.macro-current-page-name`. **Do NOT reload** — a reload discards unsaved edits and is not needed; the editor self-heals after dismiss+pause.
- **`document.title` (and often `.macro-current-page-name`) is STALE on in-app page navigation** — they refresh only on Save and frequently read the prior page. **Verify the active page via the selected CONTENTS row** gaining classes `current-display selected`, not `document.title`:

  ```bash
  playwright-cli --raw eval '() => [...document.querySelectorAll(".mstrmojo-VIUnitList .item.unit")].filter(e=>e.offsetHeight>0 && /selected|current-display/.test(e.className)).map(e=>e.textContent.trim())'
  ```

- **CONTENTS-tree page navigation requires a REAL Playwright click on the row's `span.txt`** (or a snapshot ref). Pixel `mousemove`/`mousedown`/`mouseup` on the row is **flaky and silently no-ops** — the tree auto-scrolls after a Copy-to-New-Page/Chapter so eval-captured coords go stale, and even fresh coords don't always actuate the row handler. Use the selector-based `click` (it self-waits, one call); `click <x> <y>` is **invalid and crashes the CLI** (the `click` subcommand takes a target ref/selector, not raw coordinates). Tag the row first if you need a unique selector:

  ```bash
  playwright-cli click "span.txt:has-text('1.3 Page · Freeform Layout')"
  ```

## Rule of thumb

**Prefer waiting for a specific DOM signal over a fixed timeout.** Fixed timeouts hide flakes on slow CI and waste time on fast runs.

## TODO

- [ ] Specific wait recipes per feature (report load, prompt panel render, save confirmation).
- [ ] Network-idle wait pattern (once we have a case where DOM-level wait isn't enough).

## `playwright-cli type` takes **ONLY text** — `type <text>`, NOT `type <target> <text>` (unlike `fill <target> <text>`). Passing a target crashes the CLI with a bare Node.js stack trace AND types nothing. Worse, the *correct* single-arg form types into **whatever element currently has focus**, and a preceding `playwright-cli click '<input>'` does **not** reliably move focus in `mstrd-CapsuleComboBox` widgets — so the text silently lands in the last-filled field and corrupts it (observed: "webmail" appended to the Subscription Name, producing `SUB_PlainEmailwebmail`, with no error anywhere). Always focus with an explicit JS `.focus()` and assert `document.activeElement` **before** calling `type`, then re-read the previously filled field afterwards.

```text
# WRONG - crashes (Node stack trace), types nothing
# playwright-cli type '.mstrd-CapsuleComboBox-input' "webmail"

# WRONG - single-arg form is right, but click did not focus -> text lands in the PREVIOUS field
# playwright-cli click '.mstrd-CapsuleComboBox-input'; playwright-cli type "webmail"

# RIGHT - focus via JS, assert, then type
playwright-cli --raw eval '() => { const i=document.querySelector(".mstrd-RecipientComboBox .mstrd-CapsuleComboBox-input"); i.focus(); return {focused: document.activeElement===i}; }'   # must be true
playwright-cli type "webmail"
playwright-cli --raw eval '() => document.querySelector(".mstrd-RecipientComboBox .mstrd-CapsuleComboBox-input").value'   # confirm it landed here
```

Evidence: BCIN-8194 Stage-5 object creation (SUB_PlainEmail), playwright-cli on Node.js v25.8.1
## Library report xtab context menus do not close on Escape or a JS footer click; a real pointer click on empty grid dismisses them.

```text
playwright-cli mousemove 800 600; playwright-cli mousedown; playwright-cli mouseup
# not: playwright-cli press Escape  (leaves the menu)
# not: document.querySelector('.report-footer').click()
```

Evidence: After Subcategory header right-click plus Shift+F10, two .mstrmojo-xtab-menu nodes stayed open. playwright-cli press Escape left 1 menu. JS click of .report-footer left 1 menu. Real pointer mousemove 800 600 then mousedown/mouseup dismissed to openMenus=0. Caret .icon-v-down.edit-nav-arrow remained visible.
## A 503 on seamless-edit renderMode blanks the /edit surface. Do not reload. If a later tab shows #loginForm, one lane-user --raw login can restore the live consumption instance (move still applied) so Edit with current selections can be retried; renderMode 204 is the success handshake.

```text
# first attempt: PUT .../renderMode => 503; editor File/Format/View + Server Error
# do NOT reload /edit
# if #loginForm: source .env; fill #loginForm username then password --submit --raw (one attempt)
# success: href includes /MicroStrategyLibrary/app, loginForm false, incorrect false, account or search present
# retry: hover leave/reenter .icon-v-down.edit-nav-arrow; click only .mstrd-EditItemContainer
# expect POST instances?newDocumentInstance=false 201 and PUT renderMode 204 twice
```

Evidence: First Edit with current selections on 0C8EF0EE9F4988A505BC08B2A2E1D2DD POSTed instances?newDocumentInstance=false 201 then PUT .../instances/9F40F663D84F7966CEB83593AECA662B/renderMode 503. Editor chrome File/Format/View only plus Server Error Sorry, an error has occurred. Dismiss OK left a blank /edit. Retry tab-new of the consumption URL rendered body 'no healthy upstream'. After ~2 min tab 1 redirected to /auth/ui/loginPage. One login as ai-admin-5 (source .env + fill #loginForm username then password --submit --raw) landed this tab on the same consumption /K53--K46 with Cost still on rows. Second Edit with current selections POSTed newDocumentInstance=false 201 instance 9F647BA30C4293FE7ECEE8BFD8D6F8E2 and PUT renderMode 204 twice; editor Rows (3) Metric Names Category Subcategory hydrated.

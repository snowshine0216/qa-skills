# OCU-Sanity-Test — Live Bring-up Notes

Env: `https://qa-env-505178.cloud.microstrategy.com` (Library/Web/Mobile). Started 2026-06-03.
Run the live browser HEADED: `agent-browser open <url> --headed`.

---

## 2026-06-08 — Bring-up against a NEW env: `stg-env-58397` (login: administrator)

New target env (replaces the unreachable qa-env-505178; `.env` updated):
- Library `https://stg-env-58397.cloud.microstrategy.com/MicroStrategyLibrary`,
  Web `…/MicroStrategy`, Mobile `…/MicroStrategyMobile`.
- Primary login **administrator** (Parts 1–3); config/mobile account **mstr** (Part 4).

**Headed scripted runs now supported:** set `OCU_HEADED=1` → `agentBrowser.buildArgs` appends
`--headed` to the `open` step, and `run.mjs` does `close --all` on a fresh (non-resume) run so the
visible window launches clean. (+2 unit tests; 53 green.) e.g.
`OCU_HEADED=1 bash scripts/run.sh --part part1-dashboard`.

### Confirmed declarative fixes on this env (applied to part1-dashboard.json)
| Step | Was | Fix (live-confirmed) |
|---|---|---|
| p1-s03/04/05 login | `{label:"User Name"}` etc. | **CSS `#username` / `#password` / `#loginButton`** — classic MSTR `auth/ui/loginPage` form. Login → `/app`. ✓ |
| p1-s06 home wait | `wait --text "Create New"` | **`wait --load networkidle`**. "Create New" is a button **aria-label, not page text**, so `--text` never matches; `--url "**/app"` *also* hangs→EAGAIN because we're already at `/app` (waits for a navigation that never fires). `networkidle` resolves instantly. ✓ |
| p1-s08b Blank Dashboard | `{role:"button",name:"Blank Dashboard"}` | **CSS `.blank-dossier-btn`**. It's a native `<button class="blank-dossier-btn mstr-rc-button…" aria-label>` with **no explicit `role`**, so `find role button` misses it. ✓ |

⚠️ **`wait` primitive trap (EAGAIN):** a `wait` whose condition never becomes true blocks past the
CLI→daemon read window and fails with `Resource temporarily unavailable (os error 35) … daemon may
be busy`. It reads like an infra flake but is really "this condition can't be met." Prefer
`--load networkidle` or an element/`--fn` wait over `--text`/`--url` for already-settled states.

### Import flow on this env DIFFERS from qa-env (importAirlineSampleData handler needs rewrite)
Confirmed by hand on the New Dataset → Data Catalog dialog:
1. Dataset panel **New Data** → "New Dataset" Data Catalog dialog (left tree: GENERAL ▸ Sample Files…).
2. **Click the Sample Files _row_, not the text.** `find text "Sample Files" click` hits an inner
   text span and does NOT trigger the row's onclick. The clickable is `.mstr-datasource-custom-row`
   (eval-click it: `[...document.querySelectorAll('.mstr-datasource-custom-row')].find(r=>r.innerText.includes('Sample Files')).click()`). → opens the **File Samples** table.
3. **Select via the row CHECKBOX, not the text.** `find text "Airline Sample Data" click` does NOT
   check the box (and even-number toggling looks like nothing happened). Checking the checkbox
   enables the **Import** button (blue).
   - ⚠️ The File Samples table is **shadow DOM** (`document.querySelectorAll` is blind to it — 0 iframes,
     yet eval can't find the rows; agent-browser `find` pierces it). Row text uses **nbsp** too.
   - A **coordinate click on the checkbox worked** (viewport = screenshot×~2.01 at dpr2, e.g. Airline
     checkbox screenshot(66,291)→viewport(133,585)). A stable non-coordinate locator is still TODO —
     `find role checkbox click --name "Airline Sample Data"` did NOT resolve; needs more iteration.
4. **Import** is an mstrmojo generic-DIV button (`mstrmojo-Button-text`); `find text "Import" click`
   did NOT fire — coordinate click did. After Import the catalog shows "1 table: airline-sample-data.xls".
5. **Save** (blue, bottom-right of the catalog) commits the dataset into the dashboard. → DATASETS
   panel lists `airline-sample-data.xls` with attrs (Airline Name, Day of Week, Departure Hour, Month,
   Origin Airport, Year) + metrics (Avg Delay (min), Flights Cancelled, Flights Delayed, Number of
   Flights, On-Time, Row Count). Editor Grid ready for drag-drop.

So the handler's old `New Data → text "Sample Files" → text sample → role button Import → role button
Save` is wrong here on 3 of 5 sub-steps. **Downstream handlers (dragToVisualization, addAutoNarratives,
saveObject, verifyExport) are NOT yet re-walked on this env and likely need similar corrections.**

### New infra added during this bring-up
- **`scripts/lib/handlers/domHelpers.mjs`** — shadow-DOM-piercing locate/click helpers (walk
  document + every `shadowRoot`, nbsp-normalized text match). `pierceDomClick` (real `.click()`,
  for row onclick handlers), `pierceMouseClick` (center + real mouse-down/up, for mstrmojo
  generic-DIV buttons), `pierceCheckRow` (checkbox in the tightest matching table row). Pure
  expression-builders are unit-tested; click behavior is live-verified. `importAirlineSampleData`
  rewritten on top of these.
- **`--fn` wait variant** added to `agentBrowser.buildArgs` (`wait: { fn: "<js truthy>" }`).
- **Cold-login timing gates:** on a *cold* login the home/modals render a beat after their
  trigger, so `find` (short retry) misses them. Added `--fn` gates that poll until the element
  exists: `p1-s06a` waits for `[aria-label="Create New"]`; `p1-s08a` waits for `.blank-dossier-btn`.
  (These passed on warm resumes but failed cold — always gate modal-dependent clicks.)

### Part 1 status on this env (as of 2026-06-08 session)
Confirmed working **live** (headed), through the "build" half of Part 1:
- ✅ p1-s01–s06a Login → home (CSS + networkidle + `--fn` Create-New gate).
- ✅ p1-s07–s09 Create New → Dashboard → Blank Dashboard (`.blank-dossier-btn` + `--fn` gate) → editor.
- ✅ p1-s10 **Import** (rewritten handler, shadow-pierce) — dataset committed, all fields present.
- ✅ p1-s11–s12 **Drag-drop** Airline Name→Rows, Flights Cancelled→Metrics (existing `dragToVisualization`
  selectors `span.txt` / `.mstrmojo-VIPanelPortlet` still valid here — fieldFound+zoneFound true).
- ✅ p1-s13 **Auto Narratives** — handler mechanics work; narrative generates and contains "airline"
  ("…relative levels of cancellations by airline…"). **Handler poll-loop fixed**: it was accepting the
  transient *"Failed to generate … try again later"* error text as the narrative (and the
  `textPresent:"airline"` assert then failed). Now rejects "Generating…"/error text, polls ~90s, and
  re-clicks Generate up to 3× on persistent error. (Poll-fix not yet re-run from a clean state — the
  "Auto Summary disabled while a narrative viz is selected" caveat means validate it in a fresh run.)

**2026-06-08 (later): full build-half validated end-to-end from a CLEAN run** (`ocu_20260608_1637`,
headed): login → import → drag → Auto Narratives all pass in order. Narrative GENERATES correctly
("…compare the relative level of cancellations by airline… Southwest has the most…").
- ⚠️ **addAutoNarratives poll-loop fixed again (timing):** the first clean run still failed p1-s13 —
  the narrative was valid but the poll *rejected* it because the earlier re-Generate nudge restarted
  generation past the ~90s window. Fix: **removed the re-Generate nudge** (Auto Refresh is on; it
  recovers on its own), **poll ~150s**, and require the narrative text to be **STABLE across two polls**
  (streaming finished) before accepting. Not yet re-validated on a fresh run.

**2026-06-08 (later still): consumption half walked + handlerized — Part 1 now fully implemented
end-to-end.** Each flow below was live-discovered (user-guided), wired into a dedicated handler, and
the scenario JSON (`part1-dashboard.json`) updated to call it. 62 unit tests green.
- ✅ p1-s14 **Add filter** — `dashboardFilter {action:"add"}`. Edit-view: `.filterPanel` toggle →
  `.fp-empty-msgbox` "Drag objects here" drop zone; drag `span.txt` "Airline Name" in (eval+mouse).
  Handler ensures both `.datasetsPanel` (source) and `.filterPanel` (target) are visible first.
- ✅ p1-s15 `saveObject` ($D01) — re-walked on this env (toolbar Save + SaveAs dialog, shadow/slow,
  native waits). See commit `f9a26860`.
- ✅ p1-s20–s21 **reopen from home** — `reopenObject {name:"$D01"}`. The visible name label does NOT
  navigate; the enclosing `.mstrd-DossierItem-link` anchor does. Home grid is shadow DOM + can be below
  the fold → pierce + poll. (s20 now clicks `.item.btn.library` to reach home; s22/s23 folded in.)
- ✅ p1-s24–s25 **Export Excel/PDF** — `verifyExport`. Consumption view: Share icon
  (`[class*=icon-tb_share]`) → "Export to Excel"/"Export to PDF" → Export Settings dialog whose hot
  commit button is `.mstrd-Button--hot.mstrd-Button--lg`. agent-browser `download <sel> <path>` clicks
  it AND captures the triggered file into the run download dir (browser default dir ≠ run dir).
- ✅ p1-s26 **Unselect first filter element** — `dashboardFilter {action:"unselectFirstElement"}`.
  Consumption view: funnel `[class*=icon-tb_filter]` → Filter Data panel → filter title
  (`.mstrd-FilterItemTitle-filterTitle`) → Select All → uncheck first `.mstrd-Checkbox-label` → Apply
  (`.mstr-button-text` "Apply", via button ancestor). Result: FILTERS(1), first airline excluded.
- ✅ p1-s27 **Bookmark** — `createBookmark {name:"$BM02"}`. Bookmark icon `[class*=icon-tb_bookmark]` →
  "Add New" → `input.mstrd-BookmarkInputBox-input` → Save scoped to `.mstrd-BookmarkInputBox` (avoids
  matching any other "Save" on the page).
- ✅ p1-s31 **Home** — click `.mstr-nav-icon.icon-library`.

### 2026-06-09: Part 1 VALIDATED unattended, cold, end-to-end ✅
Run `ocu_20260609_1357` (headed, cold start→finish): **all 26 steps `ok`**, both downloads captured
(`p1-xlsx.xlsx`, `p1-pdf.pdf`), zero failures, auto-cleanup ran. 62 unit tests green. The first cold
run surfaced 6 timing/selector bugs in the "live-confirmed step-by-step" handlers — each was
re-diagnosed against the live DOM and fixed (the step-by-step bring-up had masked them because the UI
was in a hand-settled state). The corrected mechanisms (these SUPERSEDE the earlier bullets above):

- **p1-s13 Auto Narratives** — poll the clean `.summary-container`, NOT the longest `[class*=Summary]`
  match. The outer `.autonarratives … has-header-banner` wrapper is longer and appends a stale
  "Failed to generate … try again later" banner, which tripped the ERROR check and rejected an
  otherwise-successful narrative. (The chatbot Page Summary had generated fine.)
- **p1-s14 Add filter** — switch to the FILTER tab by clicking the **"Filter" tab DIV** in
  `.mstrmojo-VIIconTabList` (Editor | Filter | Format), with `.mstrmojo-VIIconTabList-menuBtn` overflow
  fallback — NOT the stale `.filterPanel` toggle. Active tab exposes `.fp-menu`. (The add flow itself is
  `.fp-menu` ⋮ → "Add Filters" picker → select row → OK via real mouse, not a drag.)
- **p1-s15 Save** — commit the SaveAs dialog with a **real mouse click** on `.okButton`
  (`pierceMouseClick`). It's a generic mstrmojo DIV button; a CSS/DOM `click` is a silent no-op (dialog
  stays open, URL keeps `isNew=true`).
- **p1-s16 (new) + s20 Home** — `saveObject` returns the instant the URL drops `isNew=true`, before the
  editor toolbar re-renders, so the s20 click on `.item.btn.library` hit a not-yet-present element.
  Added s16: `wait --fn "!!document.querySelector('.item.btn.library')"` before s20.
- **p1-s21 Reopen** — reopen via **quick-search**, not the "Date Viewed" home grid: a freshly-saved
  object is NOT in that grid. Type the name into `input[placeholder="Search"]`, then click the matching
  `.mstrd-QuickSearchShortcutItem` row.
- **p1-s24/s25 Export** — a previous export leaves the Share menu OPEN, so a blind Share-icon click
  TOGGLES it shut (broke back-to-back Excel→PDF). `verifyExport` now clicks Share only when the export
  item isn't already visible, polling until it shows.

Validation was piecewise-then-whole: live DOM diagnosis per failure → fix → `--resume --from-step`
to re-walk the tail on the live daemon → final clean cold run (`1357`) for the unattended proof.

### 2026-06-10: Part 2 (report) VALIDATED unattended, cold, end-to-end ✅
Run `ocu_20260610_1142`: **11/11 steps `ok`**, xlsx+pdf captured, cleanup ran. 63 unit tests green.
Part 2 now runs STANDALONE: new idempotent `ensureLoggedIn` preamble (p2-s00) skips login when a prior
part already authenticated. Live-walked mechanics (all encoded as handlers):
- **p2-s01 `createBlankReport`** — "Create New → Report" is a click-triggered FLYOUT (Report /
  Freeform SQL / Python Query), unlike Dashboard's plain menuitem. Trigger zone = the row's
  text-wrapper at **left+30% width** via REAL mouse (center / `a[role=menuitem]` / hover / React
  onClick all fail); retry loop (a miss dismisses the menu). Then DOM-click the
  `.…-report-submenu-item` titled "Report" (React handler, plain .click() works; picker renders ~3s)
  → `button.blank-dossier-btn` (same class as Part 1's dashboard modal) → `…/edit?isNew=true`.
  Project defaults to **Consolidated Education Project** (no Tutorial step; Year lives under
  Forecasting there).
- **p2-s06 `addObjectToRows`** — panel drag AND right-click dead under synthetic input (right-click
  only yields the report-level File menu). Working path: "Shortcut, Attributes." → panel search
  (`aria-label="Type text and hit enter to search."`) + Enter → invoke React **onDoubleClick** prop on
  `.object-item-container[aria-label="Attribute, Year."]` → lands in Rows.
- **p2-s07 `resumeDataRetrieval`** — Resume = `.btn-wrapper` enclosing `.single-icon-library-resume`;
  it's a TOGGLE → exactly ONE real-mouse click (DOM+real double-click re-paused it live).
- **p2-s09 `saveObject`** — report editor opener is `button.save-btn` (added as fallback after the
  dashboard's `.mstrmojo-VIToolbar .save-button`); SaveAs dialog is the SAME mstrmojo editor. First
  okButton click can no-op while the dialog settles → commit now retries until the dialog closes.
- **p2-s13 Home** — report editor has NO `.item.btn.library`; use `.mstrd-LibraryNavItem-link`.
- **p2-s14/s17/s18 reopen + exports** — Part 1 handlers (`reopenObject` quick-search, `verifyExport`)
  work unchanged on reports; consumption-view Share/bookmark icons identical.

### 2026-06-10 (later): Part 3 (BI Web) VALIDATED + full 3-part journey cold ✅
Run `ocu_20260610_1203` (`--part part1-dashboard,part2-report,part3-web`): **40/40 steps `ok`** —
Part 1 builds D01, Part 2 builds R01, Part 3 opens both in BI Web; cleanup at the end. run.mjs now
accepts comma-separated `--part a,b,c`. Live-walked BI Web mechanics (handlers `biWebLogin`,
`biWebOpenObject`):
- **Login** — `/MicroStrategy/servlet/mstrWeb` form is `#Uid`/`#Pwd` + submit input with NUMERIC id
  `3054` (invalid as CSS `#id`) → target `input[type=submit]`. Skip when session already live.
- **Project entry** — DOM-click the EXACT-text anchor ("Consolidated Education Project"); the FIRST
  entry shows a submit-only interstitial login (session carries creds) → click `input[type=submit]`
  when present; later entries go straight to "Home. Strategy".
- **Folder/object nav** — DOM-click exact-text anchors ("Shared Reports", object name); agent-browser
  `find text` can hit the welcome tiles' description text instead.
- **Rendering is SLOW** — a dashboard takes ~25s after title appears (body innerText empty meanwhile)
  → poll innerText for expected content (e.g. "Airline"/"Year"), don't trust networkidle.
- **NO browser back** — BI Web is POST-driven; `back` lands on `chrome-error://` → each object open
  re-opens `$WEB_URL` from scratch (session held, no re-login).

### 2026-06-10 (final): Part 4 (Mobile) VALIDATED + FULL 4-PART JOURNEY cold ✅
Run `ocu_20260610_1253` (default invocation, no `--part`): **41/41 steps `ok`** — the complete OCU
sanity journey unattended. Part 4 mechanics (handler `mobileAdminCheck`, read-only):
- **/MicroStrategyMobile is HTTP BASIC auth** (browser challenge, no page form — plain `open` dies
  with `ERR_INVALID_AUTH_CREDENTIALS`). The old scenario's form-login steps (User name / Sign In)
  never existed on this env. Fix: URL-embedded creds `https://user:pass@host/path` (URL-encoded)
  → lands on `/servlet/mstrWebAdmin` "Administrator Page".
- The admin landing directly shows the **"Connected servers:"** table (no nav click needed); each
  connected I-Server row has an `input[value="Disconnect"]` action. The Disconnect buttons render
  AFTER the table text (progressive render) → poll for them, don't single-shot.
- Sanity = table present + ≥1 Disconnect button. **NEVER click Disconnect** (it would disconnect the
  Mobile Server from the I-Server).

### 2026-06-10 (evening): SECOND ENV VALIDATED — tec-l-1265449.labs ✅ (portability pass)
Run `ocu_20260610_1840` (default invocation): **41/41 steps `ok`** on
`tec-l-1265449.labs.microstrategy.com`. Part 1 passed 26/26 cold FIRST TRY (zero selector drift).
Portability fixes found by the self-heal loop on this env (all encoded):
- **Self-signed cert (labs)** — `open` dies `ERR_CERT_AUTHORITY_INVALID` → run with
  `AGENT_BROWSER_IGNORE_HTTPS_ERRORS=1` (env var, no code change).
- **Stale-session locale** — a leftover session rendered the Library home in zh-CN ("新建" for
  Create New), breaking every text/aria selector; a FRESH browser session renders English. Fresh
  runs `close --all` first, so cold runs are immune; beware when probing manually.
- **Default project differs** — tec = "MicroStrategy Tutorial" (stg = Consolidated Education).
  New optional `OCU_WEB_PROJECT` env var → `$WEB_PROJECT` in part3-web.json (quote values with
  spaces in `.env` — it is `set -a`-sourced by run.sh!). Year attribute exists in both projects.
- **addObjectToRows hardened** — panel search results slower on tec (>6s) → poll 18s + re-Enter
  midway; the Attributes shortcut tile only exists at panel ROOT → click it only when present
  (search works at any scope level).
- **BI Web project login is a FULL form on tec** — #Uid/#Pwd + 2 submits (Login + Guest), unlike
  stg's submit-only interstitial. `biWebOpenObject` now handles both shapes (creds passed as args).
- **Mobile Basic auth via header** — Chrome rejects `user:pass@` URLs on untrusted-cert hosts →
  `mobileAdminCheck` now sends origin-scoped `--headers '{"Authorization":"Basic <b64>"}'`
  (works on both envs; keeps the password out of the URL).
- **REAL FINDING caught:** first Part 4 run correctly reported "No Intelligence Servers are
  currently connected" on tec — genuine env state (user reconnected; rerun green). The sanity
  check works.

### Cleanup owed (this env)
- Orphan **"New Dashboard"** dashboards from bring-up runs `ocu_20260608_1518` and `ocu_20260608_1607`
  (airline dataset imported, never named/saved). Delete via Web/Workstation when convenient.
- Orphan **`R01_walk_0610`** report (2026-06-10 manual Part 2 walk) + a few unsaved "Blank Report"
  editor throwaways (never persisted — likely no objects). Delete `R01_walk_0610` when convenient.

## Confirmed Part 1 selector corrections (applied to part1-dashboard.json)

| Step | Was | Actual (confirmed live) |
|---|---|---|
| Login username | label "User name" | label **"User Name"** |
| Login button | role button "Login" | role button **"Log in with Credentials"** (disabled until both fields filled) |
| Create dashboard | — | Create New → **menuitem "Dashboard"** opens a **"New Dashboard" modal** → click **button "Blank Dashboard"** (new step `p1-s08b`) |
| Metric name | "Flight Cancelled" | **"Flights Cancelled"** (plural) |
| Attribute name | "Airline Name" | "Airline Name" ✓ |
| Sample dataset | "Airline Sample Data" | visible text "Airline Sample Data" ✓ (a11y tree concatenates to "AirlineSampleData") |

## Confirmed working flows
- Login (fill User Name + Password, click "Log in with Credentials") → `/app` home. ✓
- `find role button --name "..."` is RELIABLE for buttons: Create New, New Data, Import, Blank Dashboard, Save all worked.
- Dataset import handler sequence is correct: New Data → (data-source catalog) → **Sample Files** → File Samples table → select **Airline Sample Data** → **Import** → "New Dataset" preview → **Save**. Dataset loads as `airline-sample-data.xls` with fields: Airline Name, Day of Week, Departure Hour, Month, Origin Airport, Year (attrs); Avg Delay (min), Flights Cancelled, Flights Delayed, Number of Flights, On-Time, Row Count (metrics).

## ⚠️ Key blocker: text-targeted steps & drag-drop need a DOM/eval handler
- `agent-browser find text "Airline Name"` **FAILS** even though the field renders as `<span class="txt">Airline Name</span>` in the top document (no iframe). **ROOT CAUSE:** the field text uses a non-breaking space — the actual string is `Airline Name` (char code 160), not `Airline Name` (U+0020). So an exact match with a normal space never hits. Any field-name match must normalize ` `→` ` (or match the nbsp form). This applies to all dataset field names in the panel (attributes + metrics).
- Therefore the `dragToVisualization` handler (add Airline Name → Rows, Flights Cancelled → Metrics, Airline Name → Filter) cannot use `find text` + `drag`. It needs a **custom eval-based handler**: locate the `span.txt` field by exact text via `document` walk, get its element, and drive a DnD to the editor zone (`generic "Rows"` / `"Metrics"` / `"Filter"`), or use the field's add affordance (double-click / context menu) discovered via DOM.
- Implication for the design: keep role/button steps declarative; route field-panel interactions and drag-drop through `eval`-based custom handlers (the hybrid architecture's intended escape hatch). `find text` is acceptable only where the target is a real role-bearing control.

## ✅ Drag-drop solved (eval + real mouse events)
`dragToVisualization` now: matches field span (`span.txt`) and shelf (`.mstrmojo-VIPanelPortlet` whose `.mstrmojo-EditableLabel` starts with the zone name) by **whitespace-normalized text inside `eval`**, reads element-center coords, then drives `agent-browser mouse move/down/move…/up`. Live-confirmed adding Airline Name→Rows, Flights Cancelled→Metrics, Year→Columns. `find`/`drag`/`dblclick` all fail on these mstrmojo widgets; low-level mouse works. Generalizable technique for any mstrmojo field/shelf interaction.

## ✅ Auto Narratives solved (toolbar "Auto Summary")
On this version the feature is the toolbar **"Auto Summary"** icon (not an "Insight+ → Auto
Narratives" menu). `addAutoNarratives` now: hover-scans the `.mstrmojo-VIToolbar .icn` buttons and
matches the **tooltip** ("Auto Summary"; the icon has no stable DOM attribute — only a base64-SVG
background), clicks it, sets the instruction in the contenteditable `.mstr-chatbot-chat-input__textarea`
(Selection-API select-all → Backspace → real `keyboard type`; find/fill can't target it), clicks
**Generate**, and polls the summary panel for a non-empty narrative. All sub-steps live-confirmed
by hand (narrative generated: "...no statistically significant trend... exception is Comair Inc...").
- ⚠️ Caveat: "Auto Summary" is an *information-window* viz; the toolbar button is **disabled while
  a narrative viz is already selected** (tooltip "Information windows cannot be added to an
  information window"). The clean scripted flow selects the grid viz first, so it's enabled. A
  full end-to-end handler run is best validated on a fresh dashboard during the scripted Part 1 run.
- Tooltip needs ~700ms hover-intent before it renders (handler waits 700ms per icon).

## ✅ Save flow SOLVED — `saveObject` handler built (stable CSS selectors)
Re-walked live 2026-06-04 to pin down **stable** selectors (the prior session had clicked an
unstable `@e9` ref). `scripts/lib/handlers/saveObject.mjs` now does the full SaveAs flow and is
live-confirmed end-to-end on the **dashboard** editor (title became `OCU_SAVETEST_0604`, URL
dropped `?isNew=true`). Wired into `part1-dashboard.json` (p1-s15) and `part2-report.json` (p2-s09),
replacing the four broken `role=button "Save"` / `label "Name"` / `text "Shared Reports"` steps.

Confirmed stable selectors (all CSS — agent-browser `click`/`fill` accept CSS directly):
- **Open SaveAs dialog:** `.mstrmojo-VIToolbar .save-button` (toolbar Save is a generic DIV; the
  `.save-button` class is its stable anchor — `find role button "Save"` FAILS).
- **Name input:** `input.mstrmojo-SaveAsEditor-nameInput` — use `agent-browser fill <css>` (native
  clear+type; Ctrl+A does NOT clear MSTR inputs). ⚠️ Earlier note said class `-n`; that was a
  truncated-inspection artifact — the real class is `…-nameInput`. Always read the FULL className.
- **Commit:** `.okButton` (dialog Save is a generic DIV; `.okButton` = `mstrmojo-Button … hot
  okButton` is its stable class).
- **"Save in" defaults to "Shared Reports"** (present in the dialog tree) → no folder step needed
  in the default case.
- **Success signal:** editor URL drops `?isNew=true` and gains the object id. The handler polls
  `location.href` for `isNew` to clear.
- ⚠️ SaveAs dialog only appears for a **new** (`isNew`) object; saving an already-saved object
  saves in place silently (no dialog).
- ⚠️ The dialog (`mstrmojo-SaveAsEditor…`, `.okButton`) is shared across editors, but the toolbar
  Save selector was confirmed on the **dashboard** editor only — the **report** editor toolbar Save
  (p2-s09) is not yet live-confirmed. If it differs, the handler fails fast at step 1 (clear msg →
  self-heal).

### ⚠️ Login locator finding (potential manifest issue)
The login username/password fields are `textbox "User Name"` / `"Password"` in the a11y tree, but
**`find label "User Name"` AND `find role textbox --name "User Name"` both FAIL** on this env;
only fill-by-`@ref` worked during the re-walk. The manifest p1-s03/p1-s04 use `{ label: "User
Name" }` / `{ label: "Password" }` — **needs live re-confirmation**; may require a different locator
(e.g. CSS on the input, or `find text`). Flagged for the next full scripted run.

### ⚠️ Recurring MicroStrategy patterns (apply everywhere)
1. **Many "buttons" are generic DIV/SPAN, not role=button.** `find role button --name` works for
   SOME (Create New, New Data, Import, Blank Dashboard, Generate) but FAILS for others (dashboard
   Save, dialog Save). When it fails, fall back to eval-center-coordinate click.
2. **Text inputs / contenteditables need Selection-API clear or `fill`, not Ctrl+A.**
3. **Custom-rendered text uses U+00A0 (nbsp)** — match with whitespace normalized.
4. **Toolbar icons have no stable attribute** — identify by hovering + reading the tooltip (~700ms).

### ⚠️ Object deletion is NOT available from the Library home (cleanup-surface finding)
The Library home info-window only offers **"Remove from Library"** (unpublish), **"Manage Access"**,
and **"View More"** — there is **no true Delete** of the object from this surface. Real object
deletion needs the **Web (`/MicroStrategy`) or Workstation** surface. Implication for
`cleanupRunObjects`: end-of-run cleanup cannot fully delete run-suffixed objects from the Library
home; it must either operate on the Web surface or settle for "Remove from Library" (best-effort).

### Cleanup TODO (owed — 3 throwaways in Shared Reports, Consolidated Education Project)
Created during bring-up; delete via Web/Workstation when convenient:
- `New DashboardOCU_BRINGUP_TEST` (prior session)
- `New Dashboard` (2026-06-04 — saved with default name when an early fill used the wrong, truncated
  selector; id `46DD2852…`)
- `OCU_SAVETEST_0604` (2026-06-04 — saveObject end-to-end confirmation; id `1866E822…`)

## Still to validate (Parts 1 continued + 2-4)
- Reopen-from-home, Share → Export to Excel/PDF download capture (`verifyExport` — Share menu
  labels + download dir unconfirmed), filter shelf (p1-s14) + unselectFirstFilterElement (p1-s26),
  bookmark. Then Parts 2–4.
- Auto Narratives (Insight+) add-visualization flow + non-empty assertion.
- Save dialog (name + "Shared Reports" folder), reopen, Share → Export to Excel/PDF (download capture), filter unselect, Bookmark.
- Part 2 (report: Create New → Report → MicroStrategy Tutorial → Blank Report → Year → Resume Data Retrieval → save/export).
- Part 3 (BI Web `/MicroStrategy` login + open D01/R01).
- Part 4 (Mobile `/MicroStrategyMobile` login as `mstr` + Connected Servers "Disconnect").

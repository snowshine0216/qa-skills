# OCU-Sanity-Test — Handoff

Deterministic end-to-end MicroStrategy sanity test. Built 2026-06-03 on branch `lizhu_test`.
This doc is the single-page resumption point. Companion docs:
- Spec: `docs/superpowers/specs/2026-06-03-ocu-sanity-test-design.md`
- Plan: `docs/superpowers/plans/2026-06-03-ocu-sanity-test.md`
- Live findings: `BRINGUP-NOTES.md` (in this folder)

## What it is

A repeatable 4-part browser sanity sweep of the MicroStrategy platform, run as a
**deterministic "stack of scripts" that needs no AI on the happy path**. AI engages **only on a
step failure** to classify the cause and self-heal selector drift.

- **Part 1** — Library dashboard: import Airline Sample Data → build viz (Airline Name ×
  Flights Cancelled) → Auto Narratives → filter → save `D01_Lizhu_<runid>` → reopen → Export
  Excel/PDF → filter unselect → bookmark `BM02`.
- **Part 2** — Library report: blank report → Year → Resume Data Retrieval → save `R01_Lizhu_<runid>`
  → reopen → Export Excel/PDF.
- **Part 3** — BI Web (`/MicroStrategy`): open D01 and R01, verify.
- **Part 4** — Mobile Server (`/MicroStrategyMobile`, 2nd account): Connected Servers show "Disconnect".

## Architecture (hybrid, "Approach C")

```
SKILL.md (command: bash scripts/run.sh)
  run.sh → run.mjs        ← 100% deterministic, no AI
    preflight: validate 3 URLs + 2 credential sets (fail-fast reminder)
    for each part: run declarative steps + named handlers via agent-browser
    on step failure → write failure-<part>-<step>.json, LEAVE browser daemon alive, exit 2
  Orchestrator (Claude, per SKILL.md)   ← AI engages ONLY here
    reads failure → ocu-failure-analyst agent → SCRIPT_BUG (patch manifest selector, resume)
                                              / PRODUCT_ISSUE / ENVIRONMENT (stop, report)
    resume: run.sh --resume --run-id <id> --part <p> --from-step <stepId>
```

- **Declarative manifests** (`scenarios/part1-4.json`): each step maps to one `agent-browser
  find role|text|label` call — no snapshot, no AI. Hard asserts + screenshot per step.
- **Custom handlers** (`scripts/lib/handlers/`): the gnarly ~20% (import dialog, drag-drop,
  Auto Narratives, export verification, cleanup).
- **Self-heal** auto-patches declarative selector drift only; handler bugs are *proposed* not
  auto-applied; product issues stop and report. Max 3 heal attempts/step.
- Object names are run-suffixed (`D01_Lizhu_<runid>`); cleanup deletes them at the end;
  `state.json` persists base state only (no secrets).

## Status

- **Build: complete.** 13 plan tasks done + a review-fix pass. **63 unit tests green**
  (`npx vitest run skills/ocu-sanity-test/`). Pure lib + boundary-mocked runner + preflight
  smoke. Handlers are live-verified, not unit-tested.
- **Live bring-up: in progress** against `https://qa-env-505178.cloud.microstrategy.com`.
  **Part 1 VALIDATED unattended, cold, end-to-end** on `stg-env-58397` (run `ocu_20260609_1357`,
  26/26 steps `ok`, xlsx+pdf downloads captured; 62 unit tests green):
  - ✅ Login → home → Create New → Blank Dashboard modal → editor.
  - ✅ Full dataset import flow (New Data → Sample Files → Airline Sample Data → Import → Save).
  - ✅ **Drag-drop solved** — `dragToVisualization` (eval+mouse) confirmed adding fields to
    Rows/Columns/Metrics.
  - ✅ **Auto Narratives solved** — `addAutoNarratives` (toolbar "Auto Summary" → instruction →
    Generate → poll narrative). All sub-steps live-confirmed by hand. See BRINGUP-NOTES §Auto Narratives.
  - ✅ **Save flow SOLVED** — `saveObject` handler built + live-confirmed end-to-end on the dashboard
    editor (stable CSS: `.mstrmojo-VIToolbar .save-button` → `fill input.mstrmojo-SaveAsEditor-nameInput`
    → `.okButton`; success = URL drops `?isNew=true`). Wired into p1-s15 and p2-s09 (replacing the 4
    broken role=button save steps). **51 unit tests green** (+5). See BRINGUP-NOTES §Save flow SOLVED.
  - ✅ **Consumption half SOLVED + validated:** `dashboardFilter` add (p1-s14) + unselectFirstElement
    (p1-s26), `reopenObject` (p1-s21), `verifyExport` Excel/PDF with download capture (p1-s24–s25),
    `createBookmark` (p1-s27), nav-home (p1-s31).
  - ✅ **Cold-run hardening (2026-06-09):** the first unattended cold run exposed 6 timing/selector
    bugs that step-by-step bring-up had masked; all fixed and re-validated. Auto Narratives →
    `.summary-container` (not the error-banner wrapper); filter tab → `.mstrmojo-VIIconTabList` "Filter"
    DIV (not `.filterPanel`); Save commit → real-mouse `.okButton` (CSS click is a no-op); new s16
    `wait --fn` for `.item.btn.library` before s20; reopen → quick-search (not the home grid); export →
    don't re-toggle an already-open Share menu. See BRINGUP-NOTES §2026-06-09.
  - ✅ **Part 2 (report) VALIDATED unattended cold** (run `ocu_20260610_1142`, 11/11 ok, xlsx+pdf;
    63 unit tests green). New handlers: `ensureLoggedIn` (idempotent standalone-login preamble),
    `createBlankReport` (click-flyout: left+30% real-mouse trigger + DOM-click option +
    `.blank-dossier-btn`), `addObjectToRows` (panel search + React onDoubleClick — drag/right-click
    dead), `resumeDataRetrieval` (ONE real-mouse click; it's a toggle). `saveObject` gained the
    report-editor `.save-btn` opener fallback + okButton commit retry. Report-editor home =
    `.mstrd-LibraryNavItem-link`. Project defaults to Consolidated Education Project (no Tutorial
    step). See BRINGUP-NOTES §2026-06-10.
  - ✅ **Part 3 (BI Web) VALIDATED + full 3-part journey cold** (run `ocu_20260610_1203`,
    `--part part1-dashboard,part2-report,part3-web`, 40/40 ok). New handlers `biWebLogin`
    (`#Uid`/`#Pwd` + `input[type=submit]` — submit id is numeric `3054`, unusable as CSS #id) and
    `biWebOpenObject` (exact-text anchor DOM-clicks; conditional submit-only interstitial on first
    project entry; ~25s render → innerText poll; NO browser back — re-open `$WEB_URL` per object).
    run.mjs accepts comma-separated `--part`. See BRINGUP-NOTES §2026-06-10 (later).
  - ✅ **Part 4 (Mobile) VALIDATED + FULL 4-PART JOURNEY cold** (run `ocu_20260610_1253`, default
    invocation, 41/41 ok). `/MicroStrategyMobile` is HTTP BASIC auth (no page form!) → handler
    `mobileAdminCheck` opens with URL-embedded creds; admin landing shows the "Connected servers"
    table directly; ≥1 `input[value="Disconnect"]` = connected (poll — buttons render after the
    table text). READ-ONLY: never clicks Disconnect. See BRINGUP-NOTES §2026-06-10 (final).
  - 🏁 **All 4 parts validated. The skill's default `run.sh` passes cold end-to-end.**
  - ✅ **SECOND ENV validated (portability):** tec-l-1265449.labs, run `ocu_20260610_1840`, 41/41.
    Needs `AGENT_BROWSER_IGNORE_HTTPS_ERRORS=1` (self-signed cert) + `OCU_WEB_PROJECT="MicroStrategy
    Tutorial"` in .env (quoted — run.sh sources it). Handlers hardened: slower search polls, full
    project-login form, Basic-auth header for Mobile. Part 4 caught a REAL disconnected-I-Server
    state on first run. See BRINGUP-NOTES §2026-06-10 (evening).
  - ⚠️ **Login locator suspect:** `find label "User Name"` / `find role textbox` both FAIL live; only
    fill-by-`@ref` worked. Manifest p1-s03/p1-s04 use `{ label: ... }` — re-confirm next scripted run.
  - 🧹 Cleanup owed: 3 throwaway dashboards in Shared Reports (true delete needs the Web surface, not
    Library home). See BRINGUP-NOTES §Cleanup TODO.

## ⭐ Key technique discovered (reuse for any mstrmojo interaction)

MicroStrategy's editor renders dataset field names in custom `mstrmojo` spans whose text uses a
**non-breaking space (U+00A0)**. So `agent-browser find text "Airline Name"` (normal space)
**fails**, and `find`/`drag`/`dblclick` can't action these widgets.

**Working pattern** (in `handlers/dragToVisualization.mjs`):
1. `agent-browser eval` — match the field span (`span.txt`) and target shelf
   (`.mstrmojo-VIPanelPortlet` whose `.mstrmojo-EditableLabel` starts with the zone name) by
   **whitespace-normalized text**, return element-center coordinates.
2. Drive a real drag with low-level mouse: `agent-browser mouse move → down → move(intermediate)
   → move(target) → up`.

Contrast: `find role button --name "..."` is **rock-solid** for SOME real buttons (Create New, New
Data, Import, Blank Dashboard, Generate) but FAILS for others (dashboard Save, dialog Save — generic
DIVs). Prefer role/button locators; when they fail, fall back to eval-center-coordinate click; route
field-panel / shelf interactions through eval+mouse handlers.

**Four recurring mstrmojo patterns** (full detail in BRINGUP-NOTES §Recurring patterns):
1. Many "buttons" are generic DIV/SPAN, not role=button → eval-center click fallback.
2. Text inputs / contenteditables need Selection-API clear or `fill`, not Ctrl+A.
3. Custom-rendered text uses U+00A0 (nbsp) → match whitespace-normalized.
4. Toolbar icons have no stable attribute → identify by hover + tooltip (~700ms).

## Confirmed selector corrections (already applied to part1-dashboard.json)

| What | Correct value (live) |
|---|---|
| Login username | label **"User Name"** (was "User name") |
| Login button | **"Log in with Credentials"** (was "Login"), disabled until both fields filled |
| Create dashboard | Create New → menuitem "Dashboard" → **"New Dashboard" modal** → button **"Blank Dashboard"** (added step `p1-s08b`) |
| Metric | **"Flights Cancelled"** (was "Flight Cancelled") |
| Default project | "Consolidated Education Project" (Parts 1+2; Part 2's Year = Forecasting>Year there — no Tutorial step) |

## How to run

1. `cp skills/ocu-sanity-test/.env.example skills/ocu-sanity-test/.env` and fill 3 URLs + 2
   credential sets (primary for Parts 1–3, mobile for Part 4). `.env` is gitignored.
2. Deterministic run: `bash skills/ocu-sanity-test/scripts/run.sh`
   - exit 0 → `output/ocu-sanity-test/<runId>/report.md` (pass/fail matrix + screenshot evidence)
   - exit 2 → step failed; orchestrator runs the self-heal loop (see SKILL.md)
   - exit 1 → missing run inputs (error lists them)
3. Single part: `... run.sh --part part1-dashboard`
4. Resume after a heal: `... run.sh --resume --run-id <id> --part <p> --from-step <stepId>`
5. **Headed browser** (watch it): `agent-browser` runs headless by default. The script's
   `open` step is headless; for live/interactive work use `agent-browser open <url> --headed`.
   TODO: add a headed toggle (e.g. `OCU_HEADED=1` → `open --headed`) to `agentBrowser.buildArgs`.

## File map

```
skills/ocu-sanity-test/
  SKILL.md                  entrypoint + self-heal orchestrator instructions
  HANDOFF.md  BRINGUP-NOTES.md  README.md  .env.example
  scenarios/part1-4.json    declarative manifests
  scripts/
    run.sh  run.mjs         deterministic orchestrator (preflight, part loop, resume, outputs)
    lib/
      config.mjs            validateConfig/redact (required-input gate)
      state.mjs             createRunState/resolveVars/withConfigVars (run id, name suffix, $vars)
      manifest.mjs          validateManifest/resolveStep
      agentBrowser.mjs      buildArgs (step→argv) + runCommand (spawn agent-browser)
      assert.mjs            evalAssert (textPresent/downloadExists/valueEquals/elementVisible)
      failure.mjs           buildFailureContext
      runner.mjs            executeStep (declarative + handler, asserts, screenshots)
      handlers/             importAirlineSampleData, dragToVisualization (eval+mouse, CONFIRMED),
                            addAutoNarratives, saveObject (dashboard+report openers, CONFIRMED),
                            dashboardFilter, reopenObject, verifyExport, createBookmark,
                            ensureLoggedIn, createBlankReport, addObjectToRows, resumeDataRetrieval,
                            biWebLogin, biWebOpenObject, mobileAdminCheck, cleanupRunObjects,
                            registry, index
    test/                   vitest unit tests (63)
  .claude/agents/ocu-failure-analyst.agent.md   self-heal classifier subagent
```

## Next steps (resume order)

1. ✅ DONE — **`saveObject` handler** built + live-confirmed (dashboard editor) and wired into
   p1-s15 / p2-s09.
2. ✅ DONE — **login locator** confirmed: p1-s01–s06a pass cold in run `ocu_20260609_1357`.
3. ✅ DONE — **Part 1 consumption half** built, live-confirmed, AND validated in one unattended cold
   run (`ocu_20260609_1357`, 26/26 ok). 6 cold-run bugs fixed — see step "Cold-run hardening" above.
4. ✅ DONE for ALL PARTS — Part 2 cold (`ocu_20260610_1142`, 11/11); Part 3 + 3-part journey cold
   (`ocu_20260610_1203`, 40/40); Part 4 + **FULL 4-part default journey cold**
   (`ocu_20260610_1253`, 41/41).
5. ✅ DONE — headed toggle (`OCU_HEADED=1`) is wired in `run.mjs` (a fresh run closes the daemon and
   re-`open`s headed).
6. ✅ DONE for Part 1 — full deterministic journey runs cold to exit 0 with all-pass matrix + cleanup.
   Repeat per part as 2–4 come online.
7. Then finish the branch (PR/merge) once green against the live env.

**Bring-up cleanup owed:** 3 throwaway dashboards in Shared Reports (`New DashboardOCU_BRINGUP_TEST`,
`New Dashboard`, `OCU_SAVETEST_0604`) — delete via the Web/Workstation surface (Library home only
offers "Remove from Library", not true delete).

## Notes / known gaps

- `verifyExport` download capture assumes downloads land in `<runDir>/downloads`; agent-browser's
  download directory behavior on this env is not yet confirmed.
- Auto Narratives is an AI feature — assert presence (non-empty narrative), never quality; use a
  content-anchored wait, not a fixed sleep.
- Repo-wide `npm run test:vitest` shows 4 pre-existing failures in `qa-plan-orchestrator` (xmind)
  unrelated to this skill.

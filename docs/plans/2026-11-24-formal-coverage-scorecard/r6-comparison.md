<!-- Detail behind r6-results.md §2. Written 2026-11-25 by a read-only subagent after the BCIN-6386-formal freeze; the old-plan arrow mapping is a judgement against each old case's step text. -->
# BCIN-6386: old plan vs model-derived pilot plan (side-by-side)

Sources (read-only): OLD = `output/qa-test-plan/BCIN-6386/` (test-plan.md r2, cases/*.md, briefing.md) and runs `output/qa-test-run/BCIN-6386/runs/20261117-1439`, `20261118-0952`. NEW = `output/qa-test-plan/BCIN-6386-formal/` (test-plan.md, briefing.md, model/coverage.md, model/XButtonRemoveOnBase.tla). Jira read 2026-11-25 with `skills/jira-cli/scripts/jira-run.sh`; PRs read with gh. "sN" = step N of an old case.

## 1. Counts

| | OLD (r2, approved 2026-11-18) | NEW (skeleton-approved 2026-11-25) |
|---|---|---|
| Case IDs | TC-01..TC-55, TC-30 retired (a11y) = **54 active** | TC-01..TC-27, TC-27 retired (a11y) = **26 active** |
| By priority | P0 9 · P1 27 · P2 18 | P0 0 · P1 12 · P2 12 · P3 2 |
| Of which exploratory charters | 11 (TC-45..TC-55) | 0 |
| Model arrows mapped to a case | n/a (no model) | 62 of 120 (58 "Not tested: reason") |
| Model arrows the case text exercises | **32 of 120** | 62 of 120 |
| Arrow classes (start state x action) exercised | **27 of 90** | 54 of 90 |

Overlap of the 120 arrows: both plans 25 · OLD only 7 (NEW marks all 7 "Not tested") · NEW only 37 · neither 51.

Method for the OLD column: an arrow counts when an old case step starts in the arrow's state (report-mode or grid-mode start = "Editor live, matches saved"; TC-19 pauses after Edit), performs the arrow's action, and expects the arrow's result. Steps whose start state the case text does not fix (e.g. TC-48 s1 multi-drag sequence, TC-49 s3 add-back, pause state unstated) are not counted. For "Asked: save your report?" arrows the CONSUME vs CLOSED target depends on the entry route, which old cases do not state; both targets are counted when the class is exercised. Old cases on new blank reports (TC-14 s1-5, TC-32 s5) are not counted: the model has no new-report rule (`WithTemplate` not modeled, test-plan.md Context).

Per start-state group (totals add to 120):

| Start state | Arrows | OLD exercises | NEW maps | Both | Neither |
|---|---|---|---|---|---|
| ASK +G | 4 | 2 | 0 | 0 | 2 |
| ASK +RO | 4 | 2 | 4 | 2 | 0 |
| live clean | 10 | 6 | 9 | 6 | 1 |
| live clean +G | 16 | 7 | 8 | 4 | 5 |
| live clean +RO | 8 | 5 | 7 | 5 | 1 |
| live chg-exec | 8 | 4 | 3 | 3 | 4 |
| live chg-exec +G | 8 | 1 | 0 | 0 | 7 |
| live chg-exec +RO | 6 | 2 | 5 | 2 | 1 |
| paused clean | 10 | 2 | 6 | 2 | 4 |
| paused clean +G | 16 | 0 | 5 | 0 | 11 |
| paused clean +RO | 8 | 1 | 7 | 1 | 1 |
| paused chg | 8 | 0 | 3 | 0 | 5 |
| paused chg +G | 8 | 0 | 0 | 0 | 8 |
| paused chg +RO | 6 | 0 | 5 | 0 | 1 |

By theme (arrows / OLD / NEW): paused-start 56 / 3 / 26; start with an unsaved template edit 44 / 7 / 16; undo/redo 24 / 1 / 8; pause or resume step 8 / 1 / 4; Back/reload 8 / 1 / 4; session timeout 8 / 0 / 0; Save in the save dialog 4 / 0 / 2.

Legend: live/paused = editor data retrieval; clean = matches saved; chg-exec / chg = unsaved template change (executed / paused); +G = grid changed (unsaved); +RO = Report Objects changed (unsaved); ASK = "Asked: save your report?"; # = arrow row number in model/coverage.md order.
- NT-a: close and the save dialog after a grid-only removal are today's behavior (AC5); base regression suites cover them
- NT-b: undo/redo across grid-only removals and template edits is today's behavior (AC5, P10)
- NT-c: pause, resume and template edits after a grid-only removal are today's behavior (AC5)
- NT-d: Back after a grid-only removal is base behavior (BG-11), unchanged by this feature
- NT-e: saving a grid-only removal is today's behavior (AC5)
- NT-f: a session timeout after a grid-only removal is base behavior, unchanged
- NT-g: a session timeout drops every unsaved edit (base S65/S66); Q4 asks the owner to confirm the removal is one of them
- NT-h: grid-only removal is today's behavior (AC5, C3); TC-13 checks grid mode on a clean instance
- NT-i: drag-out is grid-only in both modes (AC6); TC-12 checks it live and after a removal

## 2. Model-derived combinations the old plan covers (32 arrows, 27 classes)

| # | Start state | Action → result | NEW | OLD case(s) |
|---|---|---|---|---|
| 1, 2 | ASK +G | Don't Save → CONSUME / CLOSED | NT-a | TC-43 s7 |
| 5, 6 | ASK +RO | Don't Save → CONSUME / CLOSED | TC-02 | TC-21 s4, TC-43 s3, TC-11 s4, TC-28 s1, TC-34 s1 |
| 10 | live clean | add object → live clean +RO | TC-20 | TC-23 s1, TC-41 s1 |
| 11 | live clean | menu Remove from Report → live clean +RO | TC-14 | TC-07 s6, TC-10 s3, TC-23 s4 |
| 13 | live clean | Clear all → live clean +RO | TC-10 | TC-10 s1, TC-43 s4 |
| 14 | live clean | x on chip → live clean +G | TC-13 | TC-15 s1, TC-06 s2, TC-34 s2 |
| 15 | live clean | x on chip → live clean +RO | TC-08 | TC-07, TC-08, TC-09, TC-21, TC-32, TC-39 |
| 16 | live clean | drag chip to RO → live clean +G | TC-12 | TC-12 s1, TC-48 s1 |
| 20 | live clean +G | template/filter edit → live chg-exec +G | NT-c | TC-38 s8 (s5) |
| 22 | live clean +G | Clear all → live clean | TC-13 | TC-15 s4, TC-36 s7 |
| 24 | live clean +G | x on chip → live clean | TC-13 | TC-39 s8, TC-40 s5, TC-36 s6 |
| 25 | live clean +G | x on chip → live clean +RO | TC-12 | TC-12 s2, s4 |
| 26 | live clean +G | close/Home → ASK +G | NT-a | TC-43 s7 |
| 30 | live clean +G | save or save as → live clean | NT-e | TC-39 s8, TC-40 s5, TC-36 s8 |
| 31 | live clean +G | undo or redo → live clean | TC-13 | TC-15 s2, TC-36 s6 |
| 35 | live clean +RO | add object → live clean | TC-11 | TC-09 s3, TC-41 s3, TC-23 s5 |
| 36 | live clean +RO | template/filter edit → live chg-exec +RO | TC-19 | TC-11 s2, TC-12 s3, TC-38 s5 |
| 37 | live clean +RO | close/Home → ASK +RO | TC-02 | TC-21 s4, TC-43 s2-3 |
| 39 | live clean +RO | Back/reload/close tab → CLOSED | TC-02 | TC-43 s4 |
| 40 | live clean +RO | save or save as → live clean | TC-20 | TC-21 s1, TC-08 s2, TC-10 s2, TC-40 s1 |
| 43 | live chg-exec | menu Remove from Report → live chg-exec +RO | TC-19 | TC-38 s7, TC-37 s2 (twin) |
| 45 | live chg-exec | Clear all → live chg-exec +RO | TC-19 | TC-37 s6 |
| 46 | live chg-exec | x on chip → live chg-exec +G | NT-h | TC-38 s8 |
| 47 | live chg-exec | x on chip → live chg-exec +RO | TC-19 | TC-07 s3, TC-38 s2, TC-37 s3 |
| 54 | live chg-exec +G | save or save as → live clean | NT-e | TC-38 s8 (s6) |
| 59 | live chg-exec +RO | close/Home → ASK +RO | TC-02 | TC-11 s4 |
| 62 | live chg-exec +RO | save or save as → live clean | TC-20 | TC-38 s6, TC-37 s7 |
| 69 | paused clean | Clear all → paused clean +RO | TC-17 | TC-49 s1 |
| 71 | paused clean | x on chip → paused clean +RO | TC-17 | TC-19 s1, TC-32 s3-4 (direct URL opens paused) |
| 95 | paused clean +RO | resume → live clean +RO | TC-17 | TC-19 s3 |

Notes: #12/#17 (live clean, grid-mode "Clear all" or Undo from a clean instance) are not counted: TC-15 s4 and TC-36 s7 run "Remove All" only after an earlier grid-only "x" (counted as #22). The 7 OLD-only arrows (#1, #2, #20, #26, #30, #46, #54) are all grid-mode paths NEW marks Not tested (NT-a, NT-c, NT-e, NT-h).

## 3. Model-derived combinations the old plan lacks (88 arrows: 37 mapped by NEW, 51 Not tested by either)

| Start state | Lacking | Arrow: NEW case or Not-tested reason |
|---|---|---|
| ASK +G | 2 | #3 Save (dialog) → CONSUME: NT-a; #4 Save (dialog) → CLOSED: NT-a |
| ASK +RO | 2 | #7 Save (dialog) → CONSUME: TC-02; #8 Save (dialog) → CLOSED: TC-02 |
| live clean | 4 | #9 add object → live clean +G: TC-23; #12 Clear all → live clean +G: TC-13; #17 undo or redo → live clean +G: TC-13; #18 undo or redo → live chg-exec +G: NT-b |
| live clean +G | 9 | #19 add object → live clean: TC-23; #21 menu Remove from Report → live clean +RO: TC-12; #23 Clear all → live clean +RO: TC-12; #27 drag chip to RO → live clean: TC-12; #28 pause → paused clean +G: NT-c; #29 Back/reload/close tab → CLOSED: NT-d; #32 undo or redo → live chg-exec: NT-b; #33 undo or redo → live chg-exec +G: NT-b; #34 session timeout + re-login → paused clean: NT-f |
| live clean +RO | 3 | #38 pause → paused clean +RO: TC-17; #41 undo or redo → live chg-exec +RO: TC-11; #42 session timeout + re-login → paused clean: NT-g |
| live chg-exec | 4 | #44 Clear all → live chg-exec +G: NT-h; #48 drag chip to RO → live chg-exec +G: NT-i; #49 undo or redo → live clean +G: NT-b; #50 undo or redo → live chg-exec +G: NT-b |
| live chg-exec +G | 7 | #51 close/Home → ASK +G: NT-a; #52 pause → paused chg +G: NT-c; #53 Back/reload/close tab → CLOSED: NT-d; #55 undo or redo → live clean: NT-b; #56 undo or redo → live clean +G: NT-b; #57 undo or redo → live chg-exec: NT-b; #58 session timeout + re-login → paused clean: NT-f |
| live chg-exec +RO | 4 | #60 pause → paused chg +RO: TC-17; #61 Back/reload/close tab → CLOSED: TC-02; #63 undo or redo → live clean +RO: TC-11; #64 session timeout + re-login → paused clean: NT-g |
| paused clean | 8 | #65 add object → paused clean +G: TC-23; #66 add object → paused clean +RO: TC-20; #67 menu Remove from Report → paused clean +RO: TC-17; #68 Clear all → paused clean +G: NT-h; #70 x on chip → paused clean +G: NT-h; #72 drag chip to RO → paused clean +G: NT-i; #73 undo or redo → paused clean +G: TC-13; #74 undo or redo → paused chg +G: NT-b |
| paused clean +G | 16 | #75 add object → paused clean: TC-23; #76 template/filter edit → paused chg +G: NT-c; #77 menu Remove from Report → paused clean +RO: TC-17; #78 Clear all → paused clean: NT-h; #79 Clear all → paused clean +RO: TC-17; #80 x on chip → paused clean: NT-h; #81 x on chip → paused clean +RO: TC-17; #82 close/Home → ASK +G: NT-a; #83 drag chip to RO → paused clean: NT-i; #84 Back/reload/close tab → CLOSED: NT-d; #85 resume → live clean +G: NT-c; #86 save or save as → paused clean: NT-e; #87 undo or redo → paused clean: TC-13; #88 undo or redo → paused chg: NT-b; #89 undo or redo → paused chg +G: NT-b; #90 session timeout + re-login → paused clean: NT-f |
| paused clean +RO | 7 | #91 add object → paused clean: TC-11; #92 template/filter edit → paused chg +RO: TC-19; #93 close/Home → ASK +RO: TC-02; #94 Back/reload/close tab → CLOSED: TC-02; #96 save or save as → paused clean: TC-20; #97 undo or redo → paused chg +RO: TC-11; #98 session timeout + re-login → paused clean: NT-g |
| paused chg | 8 | #99 menu Remove from Report → paused chg +RO: TC-19; #100 Clear all → paused chg +G: NT-h; #101 Clear all → paused chg +RO: TC-19; #102 x on chip → paused chg +G: NT-h; #103 x on chip → paused chg +RO: TC-19; #104 drag chip to RO → paused chg +G: NT-i; #105 undo or redo → paused clean +G: NT-b; #106 undo or redo → paused chg +G: NT-b |
| paused chg +G | 8 | #107 close/Home → ASK +G: NT-a; #108 Back/reload/close tab → CLOSED: NT-d; #109 resume → live chg-exec +G: NT-c; #110 save or save as → paused clean: NT-e; #111 undo or redo → paused clean: NT-b; #112 undo or redo → paused clean +G: NT-b; #113 undo or redo → paused chg: NT-b; #114 session timeout + re-login → paused clean: NT-f |
| paused chg +RO | 6 | #115 close/Home → ASK +RO: TC-02; #116 Back/reload/close tab → CLOSED: TC-02; #117 resume → live chg-exec +RO: TC-17; #118 save or save as → paused clean: TC-20; #119 undo or redo → paused clean +RO: TC-11; #120 session timeout + re-login → paused clean: NT-g |

Largest gaps in OLD: a removal while paused (only TC-19 s1/s3, TC-49 s1; nothing paused after an unsaved template edit), pause after a removal (#38, #60: TC-17 in NEW), Save chosen in the save dialog (#7, #8: TC-02), Undo of a later edit after a removal (#41, #63, #97, #119: TC-11), Back/reload after a removal other than from a live clean instance (#61, #94, #116: TC-02), and none of the 8 session-timeout arrows (NEW also leaves all 8 Not tested: NT-f, NT-g; INV_GONE_STAYS_GONE / Q4).

## 4. The reverse: what OLD has that the model / NEW plan lacks

No or only partial NEW counterpart:
| OLD | What | Why NEW lacks it |
|---|---|---|
| TC-02 | Setting changed while an editor is open; reload picks it up | Application context not modeled (BG-17); NEW TC-21 switches apps but never changes a setting mid-session |
| TC-18, TC-37 s2/s4/s5, TC-46 | Removal refused by a dependent (view filter, report filter, derived metric, sort, threshold) | The model has no dependents or server refusal (no such term in XButtonRemoveOnBase.tla); NEW TC-03 injects a failing call instead |
| TC-33 | Attribute with derived elements, attribute with custom sort | Object types beyond NEW TC-08's list (attribute, metric, derived metric; custom group variant Q8) |
| TC-13 (partial) | Consolidation, object prompt, hierarchy (BCIN-9431), smart and derived attribute | Same: object variety is outside the model; NEW keeps only the custom-group variant |
| TC-14, TC-32 s5 | New blank report: add, "x"/"Remove All" before first save, Save As | No new-report rule (`WithTemplate` not modeled); NEW TC-22 lists "new report from a template" only |
| TC-27 | Second browser (Firefox) | Browser matrix outside the model; NEW has no browser case |
| TC-31 | Embedding SDK host | Hosts outside the model (BG-17); NEW TC-22 checks a dashboard-embedded report only (Q9) |
| TC-35 (partial) | Query Builder and Data Import reports | NEW TC-15 lists cube subset, FFSQL, Python, MDX |
| TC-42, TC-51, TC-48 s3 | Slow network, offline drop, clicks while a removal is in flight | No timing or request-order concept in the model; NEW TC-03 is a single failed call |
| TC-44 | Large report performance | NEW: Performance not applicable |
| TC-47 | Non-plain units, shared templates | Outside model and NEW scope |
| TC-49 | "Remove All" empty-grid branch, stale Page-by/sort/subtotal state | Model abstracts the grid to flags; NEW TC-10 has no stale-state oracle |
| TC-50 s2 | Format panel banding sync after removal | Outside model |
| TC-52 s1 | Control flash before the definition loads, per privilege variant | Privileges not modeled (NEW TC-18 checks the static matrix) |
| TC-53 | admin-rest persistence and whole-object merge of `reportSettings` | REST layer outside model; NEW TC-06/TC-24 only check field absence |
| TC-29, TC-55 | Named locales (ja-JP, de-DE; ko/it/ja/pt-BR/zh-CN/fr-FR wording) | l10n outside model; NEW TC-26 names no locale |
| TC-25, TC-54 | Workstation app editor against an old server | NEW TC-06 covers it in WebStation (owner moved settings cases to WebStation, 2026-11-25) |
| TC-43 s1, s2, s5 | Esc, Cancel on the save prompt and on the error dialog | "Cancel" is not a model action (only Save / Don't Save) |

Matched (for completeness): TC-01↔NEW TC-01; TC-03/04↔TC-04/05; TC-05↔TC-07; TC-06, TC-34↔TC-21; TC-07↔TC-08, TC-14; TC-08, TC-09↔TC-09; TC-10↔TC-10; TC-11, TC-36↔TC-11; TC-12, TC-48↔TC-12; TC-15↔TC-13; TC-16, TC-35↔TC-15; TC-17, TC-22↔TC-16; TC-19↔TC-17; TC-20↔TC-03; TC-21, TC-39, TC-40, TC-41↔TC-02, TC-20; TC-23↔TC-23; TC-24↔TC-24; TC-26↔TC-25; TC-28↔TC-18; TC-32, TC-45↔TC-22; TC-38↔TC-19.

## 5. Defects linked to BCIN-6386 (BCIN-10864..BCIN-10936)

`issue view BCIN-6386` lists 14 "Relates" links in the range; JQL `key in range AND text ~ "BCIN-6386"` returns the same keys minus BCIN-10875 (linked, text does not cite it). All reporter Xue Yin; status as of 2026-11-25.

| Key | Summary (short) | Status / resolution | Found by (OLD) | NEW: case / arrow that reaches the same combination |
|---|---|---|---|---|
| BCIN-10864 | Edit URL under a report-mode app → "x" grid-only | Done / Done (26.12) | TC-32 (run 1; also TC-19), TC-45 (run 2) | Yes: TC-22 "direct /edit URL" entry path (arrow #15/#71 under that entry; entry paths not modeled, BG-17) |
| BCIN-10865 | German WebStation: Information Display header in Traditional Chinese | Done / Done (26.12) | TC-29 (run 1) | Only incidentally: TC-26 opens the same Report Settings tab in a non-English locale but checks only Remove Objects strings; no locale named |
| BCIN-10866 | "Remove All" leaves the Page-by chip / stale grid | Done / Done (26.12) | TC-14, TC-10 (run 1); TC-41, TC-42, TC-49, TC-51, TC-43 (run 2) | Yes: TC-10, arrow #13 (live clean, Clear all → +RO); briefing O4 test report includes a Page-by; the TC-10 line does not name it |
| BCIN-10867 | Refused "Remove All" leaves derived metrics on the grid | Done / Will Not Fix | TC-10, TC-14 (run 1); TC-46 (run 2) | No: needs a server refusal (view-filter dependent); not in model or NEW |
| BCIN-10868 | After a refused removal, Close discards changes with no prompt | Done / Will Not Fix | TC-06 (run 1); TC-43 (run 2) | No: arrow #37 (close → ASK, TC-02) exists, but the preceding refusal is not modeled |
| BCIN-10869 | Panels vanish after a refused metric removal (derived-metric dependent) | Done / Will Not Fix | TC-07 (run 1); TC-46 (run 2) | No: refusal not modeled; TC-08 removes a derived metric, not a metric a derived metric uses |
| BCIN-10870 | "x" on a derived metric leaves Undo enabled | Done / Will Not Fix | TC-11 (run 1, run 2) | Partly: TC-11 (Undo reset after a removal, rule INV_RFR_RESETS_UNDO) + TC-08 (derived metric chip); neither line pairs a derived metric with the Undo check |
| BCIN-10875 | Loading icon stays after "x" removes the only object (new blank report) | Done / Done (26.12) | No old case: filed 2026-11-17 by the owner (account mstr1); no run finding cites it | No: needs a new blank report (not modeled); nearest TC-17 (paused "x", #71) and TC-09 (last metric) |
| BCIN-10886 | Removing a metric a threshold uses is accepted; saved report breaks | Done / Will Not Fix | TC-46 (run 2) | No: dependents not modeled |
| BCIN-10887 | Dragging Metric Names to Report Objects removes all metrics | Done / Done (26.12) | TC-48 (run 2) | Yes at arrow level: TC-12, #16 (drag chip to RO → +G, rule: grid-only); TC-12 does not name the Metric Names chip |
| BCIN-10888 | After a network-failed removal, later removals lost on Close without prompt | Done / Will Not Fix | TC-42 (run 2) | No: TC-03 (failed call) and TC-02 (close prompt) are separate; no case chains them |
| BCIN-10911 | Resumed editor, "x" on the last object leaves the old grid | Done / Will Not Fix | No old case: found while verifying BCIN-10875 (`output/defect-verify/BCIN-10875/20261119T0107Z-claude/stale-grid-observation.md`, "outside the approved cases") | No: last object on a new blank report; nearest TC-09 (last metric; attributes remain) / TC-10 |
| BCIN-10935 | Clicks during a pending template update silently dropped | Done / Will Not Fix | TC-51, TC-42, TC-48 (run 2) | No: no timing/in-flight concept |
| BCIN-10936 | Korean Remove Objects strings inconsistent | Done / Done (26.12) | TC-55 (run 2) | Only if TC-26 runs in ko-KR (no locale named) |

Tally: OLD runs found 12 of 14 (2 found outside the old cases). NEW reaches 3 (10864, 10866, 10887), partly 1 (10870), incidentally/locale-dependent 2 (10865, 10936), not 8. Of the 8, 5 depend on server refusal by a dependent or request timing (10867, 10868, 10869, 10886, 10935), 1 on a chained failure (10888), 2 on new blank reports (10875, 10911). Note: run 2 recorded all round-1 tickets as To Do on 2026-11-18; Jira now shows them Done (resolution dates 2026-11-17..18).

## 6. Automation PRs (mstr-kiai/web-dossier)

- #25667 (merged 2026-11-20) "BCIN-6386; automate the configurable Remove Objects 'x' behavior": specs `ReportEditor_removeObjects_{appContext,newReport,privilege,reportMode}.spec.js` + config, page objects, privilege mock. Automates OLD TC-06, TC-07, TC-08, TC-10, TC-14, TC-15, TC-21, TC-28, TC-32, TC-34 (ids BCIN-6386_NN); TC-11 left out (BCIN-10870). Local run 8/10 (TC-10 failed on BCIN-10867, TC-32 on BCIN-10864).
- #25675 (merged 2026-11-20) "fix TC32 step 4 object and drop TC10's Will Not Fix step": changes `appContext` and `reportMode` specs; TC-32 s4 removes Region instead of Cost (body: BCIN-10864 fixed, s3 passes); TC-10 s4 (refused Remove All) dropped because BCIN-10867 is Will Not Fix.

## 7. Questions, alignment rows and base gaps

| NEW item | Also asked by OLD? | OLD runs answered by a defect? |
|---|---|---|
| Q1 Figma | Yes, Q1 | No |
| Q2 legacy port | Yes, Q2 (oracle = context menu) | No |
| Q3 environment / build with all repos (Align 3) | Yes, Q3 ("confirm it contains #1871") | No |
| Q4 removal = working-instance edit (dirty, Save commits, Don't Save/Back/reload/timeout restore, Save As keeps original); Align 4 | Not asked; assumed in OLD Q8/Align 3 ("only recovery is discarding unsaved changes") and asserted in TC-21 s4, TC-39 s6, TC-43; timeout never | Partly: BCIN-10868 and BCIN-10888 show paths where the dirty flag is lost (both Will Not Fix) |
| Q5 offered while paused (Align 7) | Not as a question; TC-19 asserts it (pause-mode pattern) | TC-19 passed (run 1); BCIN-10864 surfaced in TC-19 via the paused direct-URL entry, an app-context defect |
| Q6 drag-out grid-only, 219-gated (Align 7) | Partly: OLD Align 15 asks which drags stay grid-only; 219 gating of drag not asked | Yes: BCIN-10887 (Metric Names drag removes from report; fixed 26.12) |
| Q7 grid-mode "Clear all" arms Undo (Align 7) | Not asked; TC-15 title / TC-36 s7 assume it | No |
| Q8 custom group non-custom-group subtype (Align 8) | Yes, Align 6 / Q13 | No (TC-13 passed run 1) |
| Q9 hosts without app settings (Align 5) | Yes, Q6 / Align 5 (embedded SDK, TC-31) | No (TC-31 not run) |
| Q10 base gaps BG-16..18 | No (model-specific) | n/a |
| Align 1 PR #1871 "fallback" text | Yes, Align 2 | No (TC-28 passed: hidden, no fallback) |
| Align 2 spec §12 drop-from-All-Objects residual | Not an align row; accepted edge case in TC-12 s5, TC-48 s4 | No (recorded, not a defect) |
| Align 6 after a failed call, is the object still in the report? | Yes, Align 11 and 12 (two requests; reload not implemented per TC-46 code read) | Partly: TC-42 found every injected failure left the editor consistent; BCIN-10888 (later removals lost) |

Base gaps (`skills/qa-test-plan/references/models/report-editor/backlog.md` rows 29-31, all open): BG-16 no Template session (OLD covers by TC-17, TC-22); BG-17 no application/host context (OLD: TC-01, TC-02, TC-06, TC-31, TC-32, TC-34, TC-45; found BCIN-10864); BG-18 no Report Objects vs grid split (the module carries it; no OLD counterpart needed).

OLD questions with no NEW counterpart: Align 4 (open editor picks up a changed setting), Align 9 (derived metrics exempt from AC4b → BCIN-10870, Will Not Fix), Align 10 (70/73 without 219 gets no Report Objects panel), Align 13 (do pre-existing refusal defects count), Align 14 (admin-rest whole-object merge), Align 16 (ko/ja strings → BCIN-10936), OLD Q15 (TC-44 thresholds). Cannot be determined from the sources: whether NEW TC-22's "new report from a template" expects report mode; OLD run 2's I-12 recorded create-from-template as grid-only by design (owner, 2026-11-18).

# R6 pilot results: BCIN-6386-formal (behavior model + one Bombadil run)

Status: draft for the owner · 2026-11-25 · [SPEC-r6-pilot](SPEC-r6-pilot.md) items 1–7 · plan folder (gitignored)
`output/qa-test-plan/BCIN-6386-formal/` · comparison sources read only after the skeleton freeze (item 1).

> **Owner action, manual test:** **TC-25** (Workstation desktop report editor: "x" stays grid-only whatever the
> application setting) is **kept and runs by hand only**. It needs the desktop client, which no agent run drives. It
> is recorded in the plan's Assumptions (owner, 2026-11-25) and marked ★ in the plan.

## 1. What the model step produced

| Output | Count | Where |
|---|---|---|
| Cases frozen | 27 (26 active: TC-27 Accessibility retired at the gate; TC-25 kept, manual only) | `test-plan.md`, `draft.frozen.md` |
| Open questions | 10 (Q1–Q10), all answered by the owner on 2026-11-25, moved to Assumptions | `test-plan.md` |
| Developer alignment rows | 8 (rows 4, 5 and 7 decided by the owner; rows 1, 2, 3, 6 and 8 still open for developers) | `briefing.md` |
| Base gaps | 3: BG-16 (no standalone Template session), BG-17 (no application/host context), BG-18 (no Report Objects vs grid split) | `skills/qa-test-plan/references/models/report-editor/backlog.md`, commit `5f0bd701a` |
| Model arrows | 120: 62 to cases, 58 "Not tested" with a reason, 0 unmapped (arrow coverage 0.52) | `model/coverage.md` |
| Model results | 9, all placed: 5 to a question, 1 to an alignment row, 3 to a case, 5 to a BG row (a result can go to more than one) | `model/coverage.md` Results |

The results: the feature rule **INV_GONE_STAYS_GONE breaks** in 3 steps (open the editor URL, Remove from Report,
session timeout → object back), which became Q4 and Align 4. The base rules INV_NOLOSS (BG-11) and INV_ASK (BG-10)
break as they do on the base. Three reach targets became TC-17 (removal while paused), TC-09 (last metric) and
TC-19 (removal after an executed unsaved template edit). The three base gaps became BG-16 to BG-18 (Q10).
Able to fail: with removal arming Undo, INV_RFR_RESETS_UNDO breaks in 2 steps; the real module holds it.

## 2. Side by side with the approved BCIN-6386 plan

Read after the freeze: the old plan `output/qa-test-plan/BCIN-6386/` (r2), its runs `20261117-1439` and
`20261118-0952`, the 14 linked defects BCIN-10864..10936 and the automation PRs web-dossier #25667 and #25675.
Full detail: [r6-comparison.md](r6-comparison.md). The old plan's arrow mapping is a judgement made against each old case's step text. A step whose start state the
text does not fix was not counted.

| | Old plan (no model) | Pilot (model) |
|---|---|---|
| Active cases | 54 in r2 (30 at its freeze; 11 are exploratory charters) | 26 (27 frozen) |
| Questions / alignment rows (scorecard) | 15 / 16 | 10 / 8 |
| Model arrows exercised (of 120) | 32 | 62 |
| Arrow classes, start state × action (of 90) | 27 | 54 |
| USD / AI time, plan only (scorecard) | $8.45 / 25.5 min (from sessions) | $11.63 / 24.7 min (from the stage trace) |
| Owner review | not recorded | 1 min reported (gate open 890.4 min wall, overnight) |

**Arrows.** Of the 120, both plans exercise 25. The old plan alone exercises 7, all grid-mode paths the pilot marks
"Not tested" (today's behavior, AC5). The pilot alone maps 37, and neither touches 51.

**Model combinations the old plan covers well:** removal from a live, clean editor ("x", "Clear all", menu "Remove
from Report", drag-out), Don't Save and Back after a removal, Save after a removal, and removal after an executed
template edit.

**Model combinations the old plan lacks** (with the pilot case):
- the paused editor: 3 of 56 arrows (TC-17, TC-19);
- a start after an unsaved template edit: 7 of 44 (TC-19);
- Undo and Redo around a removal: 1 of 24 (TC-11);
- Save chosen in the save dialog: 0 of 4 (TC-02);
- pause after a removal (TC-17);
- Back or reload other than from a live, clean editor (TC-02);
- session timeout: 0 of 8. The pilot leaves these Not tested too (Q4).

**The reverse: what the old plan has that the model does not reach** (about 18 items):
- removals the server refuses because a dependent uses the object (TC-18, TC-37, TC-46);
- network timing and clicks while a removal is in flight (TC-42, TC-48, TC-51);
- new blank reports (TC-14, TC-32 s5);
- more object types (TC-13, TC-33) and report types (TC-35);
- a second browser (TC-27) and the Embedding SDK host (TC-31);
- performance (TC-44), the admin-rest whole-object merge (TC-53) and named locales (TC-29, TC-55);
- changing the setting while an editor is open (TC-02), and Esc or Cancel on dialogs (TC-43).

None of these is in the model: dependents, server refusal, request timing, new-report templates, hosts and locales
are outside its state.

**Defects.** 14 defects in BCIN-10864..10936 link to BCIN-6386. The old runs found 12; the owner filed BCIN-10875
by hand, and BCIN-10911 came up while verifying it.
- **The pilot reaches 3:** BCIN-10864 (TC-22, direct /edit URL), BCIN-10866 (TC-10, "Remove All" with a Page-by) and
  BCIN-10887 (TC-12, drag Metric Names out).
- **It partly reaches 1:** BCIN-10870 (TC-11 Undo and TC-08 derived metric, but no case pairs them).
- **It reaches 2 only if the right locale is chosen:** BCIN-10865 and BCIN-10936.
- **It misses 8.** Five need a refusal or request timing (10867, 10868, 10869, 10886, 10935), one needs a failure
  followed by a removal (10888), and two need a new blank report (10875, 10911).
- **By resolution:** of the 6 defects fixed in 26.12, the pilot reaches 3, reaches 2 only with the right locale and
  misses 1 (BCIN-10875). Of the 8 closed Will Not Fix, it partly reaches 1 (BCIN-10870) and misses 7.

**Questions.** The old plan also asked Q1, Q2, Q3, Q8 and Q9, plus Align 1 and Align 6. Q4 (is a removal a
working-instance edit) and Q6 (drag-out is grid-only) are new to the pilot. Defects later partly answered both:
BCIN-10868 and BCIN-10888 for Q4, BCIN-10887 for Q6.

**Automation.** #25667 automates old TC-06, 07, 08, 10, 14, 15, 21, 28, 32 and 34; TC-11 is left out because of
BCIN-10870. #25675 changes TC-32 step 4 and drops TC-10 step 4 (BCIN-10867 is Will Not Fix).

## 3. Cost per step (scorecard, plan run BCIN-6386-formal)

From the stage trace and the session usage (`run.sh collect`, 2026-11-25). Model steps are marked.

| Step | USD | Tokens (M) | AI time (min) | Owner minutes |
|---|---|---|---|---|
| sources | 3.79 | 4.23 | 10.0 | – |
| draft | 0.53 | 0.45 | 1.5 | – |
| model-author (model) | 0.00 | 0.00 | 0.0 | – |
| model-run (model) | 0.95 | 2.19 | 3.3 | – |
| coverage (model) | 1.05 | 2.73 | 2.9 | – |
| freeze | 0.00 | 0.00 | 0.0 | – |
| questions | 0.18 | 0.29 | 0.8 | – |
| briefing | 0.22 | 0.59 | 0.7 | – |
| owner-review | 4.48 | 8.39 | 4.7 | 1 (reported); gate open 890.4 wall |
| (between steps) | 0.44 | 1.71 | 0.9 | – |
| **Total** | **11.63** | **20.59** | **24.7** | **1** |

The model steps cost $2.01 (17% of the plan run,
`formal.cost.model-share` 0.172), 4.92 M tokens
and 6.1 min of AI time. model-author reads 0 because the authoring thought happens between
REPL calls and lands in the neighbouring stages (model-run, coverage). The owner-review step's USD is the session
that answered Q1–Q10 and applied the two gate changes, not the owner's time. The sources step includes the first
session's failed attempt (5.7 min).

## 4. TLC machine time

| Run | States | Wall |
|---|---|---|
| Check run `20261124T103858Z` (first break) | 17 distinct states before the break | 8.9 s |
| Full run of the six holding rules `20261124T104022Z-…Holds` | 229,095 distinct, no deadlock | ~5 s |
| Able-to-fail `20261124T104028Z` | breaks INV_RFR_RESETS_UNDO in 2 steps | ~6 s |
| Coverage graph dump (per `check-model-coverage` call) | 120 arrows | ~19 s |

Scorecard: 5 TLC runs, 36.6 s machine time, 19.9 s of coverage dumps. The two failed early check runs (exit 2) stay
in `formal/runs.jsonl`; only the latest counts.

## 5. The PBT run

**Record:** `output/qa-formal/pbt/20261125T031634Z-RPT_BOMBADIL_BCIN6386_20261125/summary.json` (featureKey
BCIN-6386, verdict **lead**, replay 3/0). Run folder (gitignored): `output/qa-test-plan/BCIN-6386-formal/pbt/20261125T031531Z-run/`.
Spec as run: [r6-pbt/spec.as-run-20261125T0316Z.ts](r6-pbt/spec.as-run-20261125T0316Z.ts); runner [r6-pbt/run.sh](r6-pbt/run.sh).

**Setup:**
- Environment: tec-l-1183620, Library 11.7.0100.00070J; Bombadil v0.8.0 `test-external` on a pre-logged-in headless
  Chrome (1024×768); lane `QA_LANE_1` (account gate passed).
- Target: copy `RPT_BOMBADIL_BCIN6386_20261125` of Tutorial "Unit Sales Paged" in the lane's My Reports (page-by,
  rows and metrics).
- Application: `APP_R6PILOT_BCIN6386_ReportMode`, created over REST for the run (Remove Objects = Remove from the
  report), because the old `APP_BCIN6386_ReportMode` was deleted mid-session (see "Environment events").
- Start and boundary: the direct `/edit` URL under that application; `--allow-url` on the copy's
  `/app/config/<app>/<project>/<copy>*` prefix; 10 minutes.
- Properties: the D6 defaults plus INV_GONE_STAYS_GONE. Within one editor session, an object removed by a chip "x",
  by "Remove All" or by "x" on Metric Names must not be in REPORT OBJECTS until it is added back. Leaving the editor
  is out of scope (Q4).

**Result:** 2,464 clicks, 175 double-clicks, 50 reloads and 17 typed inputs. All 14,378 states stayed on the copy's
`/edit` URL, and the run stopped at its time limit (03:16:34–03:26:31 UTC).

| Property | Onsets | User-visible | Triage | Reading |
|---|---|---|---|---|
| INV_ERR_noServerErrorDialog | 9 | yes | lead | "An unknown error has occurred". 7 onsets carry or sit next to `Invariant Violation: Expected drag drop context`. Five of those follow Edit Drill Map → Browse, the D6 lead. One (08:14) follows chip-"x" clicks 30–70 ms apart, and one (04:55) follows Edit Drill Map. The other 2 (02:00, 02:14) follow Undo, Report Properties or Resume around removals, with no console error at the onset |
| noConsoleErrors | 8 | no | lead | The same react-dnd invariant, plus "AG Grid: React Component 'kt' not created within 1000ms" |
| noUncaughtExceptions | 3 | no | lead | The same invariant |
| noUnhandledPromiseRejections | 13 | no | noise | Bare "Uncaught (in promise)" payloads, the aborted-load pattern D6's replay saw |
| INV_GONE_STAYS_GONE | 0 | – | **not effectively checked** | See below |

**Replay gate (2-of-3, human pace, about 3 s per action), not completed.** Three variants were rebuilt from the
action windows:
- the 08:14 rapid-"x" window;
- the 02:00 x → EDITOR → Report Objects → Undo → Report Properties window;
- the 02:14 Format → Spacing → Undo → x → Resume → x window.

Of 26 fresh sessions, only **3 were valid** (one per variant), and **none reproduced**. The 23 invalid sessions
broke for two reasons. In 9, the application had been deleted again ("Resource not found"). In 14, the lane
account's session cap was hit ("Maximum number of interactive session per user for project exceeded"). Under the
owner's D6 rule the violations stay **leads**, and nothing goes to developers. Evidence:
`output/qa-test-plan/BCIN-6386-formal/pbt/replay-gate/`.

**The feature rule did not get a real test.** The counted run shows no INV_GONE_STAYS_GONE violation, but that does
not show the product holds the rule:
- **Able to fail did not break.** A 90-second pass of the same spec under the default application (grid mode, where
  "x" leaves the object in REPORT OBJECTS, so the rule must break) did not break it (04:11, 178 clicks).
- **Four tracker weaknesses.** Typed text in the REPORT OBJECTS search box made it skip states. Clicks on a disabled
  Undo/Redo reset it. So did a double-click on a folder. And its 20-second window was longer than the gaps between
  resets. [r6-pbt/spec.ts](r6-pbt/spec.ts) fixes all four but has not had a 10-minute run.
- **The clicks rarely land.** With those fixes, a debug pass recorded about 1 tracked "x" in 151 clicks.
- **Why: the overlay.** A direct CDP probe sent a press and release with no mouse move at the icon. It landed on an
  `mstrmojo-Editor-curtain` overlay and removed nothing. With a `mouseMoved` first it hit the icon and removed
  the object; a Playwright click also works.

The log does not show how many removals the counted run made. This is the per-surface tuning cost ADR 0057 asks to
measure. The model's break (Q4) and the plan's TC-02, TC-11 and TC-20 remain the coverage for the rule.

**Tuning before the counted run** (each start, and what it changed):

| Start (UTC) | What happened | Change |
|---|---|---|
| 02:10 smoke | Clicked **Add to Favorites** (D6's blocklist misses it; ADR 0057 lists it) and **Run in Background** during execution, which left the boundary | Block favorite, run in background, Library home, New Report, Help, Bookmarks, Create Datamart; the execution overlay counts as busy. The favorite did not persist: REST shows no favorites and the copy is not in the lane's library |
| 02:27 smoke | The editor's title-bar Close goes to the app home when the editor was opened directly | Block that Close (dialog Close buttons stay) |
| 02:31 check | The chip "x" (`span.clear-icon`) and the EDITOR ⋮ have no role, so Bombadil's clicks never target them | A feature action generator: chip "x", ⋮, Remove All, double-click on ALL OBJECTS, rare Reload |
| 02:33 smoke | The property read an empty first cell, so the run ended with "no actions available" | Null-safe property |
| 02:40–02:55 | Four starts ended at once: a blank-page gap, then the application had been deleted (about 02:41) | A wait while not rendered; error-dialog OK blocked, Reload offered |
| 02:57 | App recreated. Consumption → Edit opened the editor **without** `/app/config/<app>` (3 of 3), so "x" was grid-only | Start at the direct `/edit` URL, which applies the setting on 11.7, and block consumption's Edit |
| 03:07 | `test-external` attaches as is and does **not** navigate to the origin | Log in straight onto `/edit` |
| 03:11 | A half-rendered editor offered no action | A low-weight plain Wait |
| **03:16** | **The counted run** | – |

**Environment events (not caused by this run):**
- At about 02:41 UTC every custom application on the host (about 290) was deleted, `APP_BCIN6386_ReportMode`
  included; only the built-in "Strategy" app remained. The first `APP_R6PILOT_BCIN6386_ReportMode` (B350FA19…) was
  deleted the same way between 03:26 and 03:31. This run deletes nothing, and the lane account cannot delete
  applications.
- The lane account (ai-admin-1) is shared with the AI-admin slots: 254 open connections across projects and clients.
  It hit the per-user interactive-session cap in MicroStrategy Tutorial at about 03:45. Sessions there stay open for
  hours. With the owner's approval (04:44), the 27 Library-client Tutorial sessions created in this run's windows
  were closed through the admin monitor API (all 204).

**Shared-environment changes, both owner-approved:** `APP_R6PILOT_BCIN6386_ReportMode` was created twice.
B350FA19… was removed by the wipe; 7205F083… was deleted by this run at 04:11 (204, then 404).

**Safety checks:**
- The boundary held.
- The inventory of the lane's My Reports is identical after the copy and after all runs; the copy's dateModified
  is still its creation time, so nothing was saved.
- Password scan: 0 hits for the lane or admin password in 1,052 files, the Bombadil traces included.
- The source report was not touched.

**Observations for the plan (leads, not defects):**
- On 11.7.0100 a full load of `/edit` under a report-mode application **applies** the setting. On 11.6.1200 the
  old run saw grid-only removal there (BCIN-10864, fixed in 26.12). This bears on TC-22.
- Under the REST-created application, consumption → Edit dropped the application from the URL, so "x" removed from
  the grid only (3 of 3). Under the WebStation-made application at 02:01 the same path kept it. This was not
  rechecked with a WebStation-made application on 11.7 after the wipe, and the REST body was cloned from the default
  application. It is a lead for TC-21 and TC-22.

**Tool fix found by the pilot:** `pbtLog.mjs` took a run's end from the last wall-clock line. In this log that
line is an early runner warning, so the first summary recorded 3.8 s for a 10-minute run. The end is now the later
of that line and the start plus the last relative stamp (test-first, `pbtLog.test.mjs`; formal suite 119/119).

### Counted (SPEC item 7)

After `run.sh collect`:
- **Skills reader:** `plan-scenario` rows went from 357 to 385 and qa-test-plan folders from 13 to 14 (baseline
  `output/qa-formal-spike/2026-11-24/r6/scorecard-baseline.json`). The ledger holds
  `plan-scenario:BCIN-6386-formal:plan` (caseCount 26, status skeleton-approved) and its scenario rows.
- **Formal reader:** 6 TLC runs, 2 plan folders, 5 PBT runs, 1 surface.
- **Formal verification tab (Playwright):** checked on real data at desktop 1440×900 and mobile 390×844, light and
  dark. All four sections render (40 SVGs, 5 table fallbacks), with the pilot plan, the new PBT run and the
  BCIN-6386 vs BCIN-6386-formal side by side. There were no NaN or undefined values, no console errors and no
  horizontal overflow. Screenshots: `output/playwright/formal-tab/pilot/{desktop,mobile}-{light,dark}.png`.
- **Rendering note:** the tab ignores the OS colour scheme and follows its own Light theme button. The side by side
  counts the old plan's cases at its freeze (30), not r2 (54).

## 6. Owner judgement

Owner judgement (left blank for the owner):


# Plan: BCIN-9446 WDIO page-object refactor and ship

**Status:** S1.1, S1.2, and S1.3 are implemented, independently reviewed, and verified. S2 is blocked on the unchanged case 01/06 product behavior and a deployment identity; no PR, push, or Jenkins action has started. Structured index: `docs/plans/2026-09-21-bcin-9446-wdio-refactor-and-ship.work-items.json`. Target checkout: `/Users/xuyin/.codex/worktrees/web-dossier/BCIN-9446-seamless-editing`. Current qa-wdio-author run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-wdio-author/BCIN-9446/runs/20260920T224406Z-45a9357f`.

## Context

The approved predecessor contract and implemented S1.1 authored eight WDIO cases on `codex/bcin-9446-report-seamless-editing`. The protected uncommitted baseline now contains the eleven approved WDIO/page-object/test paths. The approved authoring successor completed author and ran the eight-case local gate. Cases 02/03/04/05/07/08 pass; cases 01/06 fail their unchanged prompt-state assertions, so PR/CI remain pending.

S1.1 moved these eight cross-page workflow helpers from the spec into page objects: `enterSeamless`, `confirmPromptOptions`, `saveAndViewWithPrompt`, `saveWithPromptThenClose`, `saveToBoundFolder`, `duplicateCurrentReport`, `saveAsNewReport`, and `overwriteCreatedReport`. The repository contract in `tests/wdio/CLAUDE.md` requires waits, selectors, folder traversal, and reusable interaction logic to live in page objects.

The latest full PQ2SM run initially reported a 4/4 split. The 2026-09-21 focused diagnosis established that cases 05 and 07 reopen and delete the stale pre-overwrite ID while the replacement object contains the expected saved state:

| Case | Result | Current evidence |
|---|---|---|
| `BCIN-9446_01` | fail | Re-Prompt is enabled for the system-prompt seamless session |
| `BCIN-9446_02` | pass | object-prompt Re-Prompt and discard restoration |
| `BCIN-9446_03` | pass | duplicate, changed prompt, Save and View |
| `BCIN-9446_04` | pass | remove View Filter, Save As new, reopen |
| `BCIN-9446_05` | pass | replacement identity reopens with Year Page-by and prompted filter state; exact-name cleanup restores the folder baseline |
| `BCIN-9446_06` | fail | removed report filter returns after save; prompt remains enabled |
| `BCIN-9446_07` | pass | replacement identity contains `Rank (Cost) Ascending`; evidence screenshot attaches without stale-baseline comparison; cleanup restores baseline |
| `BCIN-9446_08` | pass | drill suppresses prompt; Back restores source |

The local-red result blocks shipping under both `qa-wdio-author` and `/ship`. This plan preserves the oracles; it does not turn product failures into passing automation.

The 2026-09-21 cleanup audit also found that cases 03, 04, and 06 register only one returned ID after creation, while cases 05/07 use exact-name cleanup. A historical `BCIN-9446_04_*` residual proves that a report can survive when creation succeeds before helper return. S1.3 pre-registers the generated name and folder baseline for all creating cases 03–07, adds bounded discovery for delayed visibility, and requires five cleanup receipts. Focused specification: `docs/plans/2026-09-21-bcin-9446-created-report-cleanup-hardening.md`.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Seamless transition owner | `ReportPage.enterSeamless({dossierPage})`; explicit dependency performs the consumption click then authoring readiness wait | Add more waiting to `DossierPage.clickEditWithCurrentSelection` | Low: one method/call-site move, but changing the existing click-only method risks three dossier callers |
| Prompt-options owner | `DossierAuthoringPage.confirmPromptOptions({timeout})` keeps the existing dialog selectors; modern save workflows live on `ReportToolbar` and receive that owner explicitly | Copy prompt-option selectors into `ReportToolbar` or use legacy `clickSave*WithPrompt` | Medium: duplicate selectors drift; legacy methods already failed on the modern report shell |
| Nested folder save owner | `SaveAsEditor.saveToBoundFolder({name,folderPath,promptOptionsOwner})` | Keep traversal in the spec or extend `LibraryAuthoringPage.saveToFolder` | Low-medium: SaveAsEditor already owns browse/search/save; LibraryAuthoringPage uses an older paginated-list path |
| Duplicate owner | `DossierPage.duplicateCurrentReport(...)`, returning `LibraryPage.currentObjectIdentity(name)` | One monolithic seamless-workflow object | Medium: the chosen split reuses existing owners and avoids a feature-specific stateful class |
| Save As overwrite identity | `LibraryPage.resolveReplacementReportIdentity(...)` queries the bound folder API by the unique generated name, excludes the pre-overwrite ID, and requires exactly one distinct type-3 replacement | Parse the post-save browser URL | Medium: the diagnosis established folder/model identities but never proved the URL changes after Save As |
| Cleanup ownership | Failure-isolated teardown deletes every exact-name type-3 report, verifies zero matches, and requires the total folder count to return to its pre-case value | Delete only the returned replacement ID | Medium: the old ID may disappear from the folder listing while still accepting DELETE 204, so cleanup unions both known IDs with every exact-name match |
| Cleanup registration and visibility | Prepare the exact generated name and baseline before cases 03–07 create anything; if no ID returns, poll discovery every 500 ms for up to 30 seconds and require two stable post-delete observations | Register one returned ID after helper completion and read inventory once | Medium: the alternative retains the observed partial-creation leak window |
| Partial overwrite recovery | Mark `replacementExpectedFromId=oldId` immediately before 05/07 start overwrite and require a delayed exact-name row with a distinct ID if the helper throws | Treat the existing duplicate as sufficient evidence that cleanup discovery succeeded | Medium: the alternative can leave the Save As replacement behind |
| Shipping gate | Preserve all eight expected results and wait for product fixes for cases 01/06 after S1.2 makes 05/07 truthful | Skip, defer, invert, or waive red cases | High: the alternative invalidates the operator-approved coverage and staged ship policy |

## Assumptions & open questions

- **Authoring authority:** successor run `20260920T224406Z-45a9357f` retains the exact eleven-path scope, head/base/title identity, and adds the S1.2 exact-name identity/cleanup requirement. Its digest was approved at 2026-09-20T23:04:51Z and author validation passed.
- **Ticket and executor identity:** the head remains `codex/bcin-9446-report-seamless-editing`; commit and PR titles use `QAC-569;`; `/ship` alone owns all external actions.
- Product remediation for cases 01 and 06 is an external prerequisite (`RP1`). Cases 05 and 07 are S1.2 automation remediation; their product assertions remain unchanged.
- Deployment identity is an operator/deployment-owner-attested `pq2sm-deployment-identity/v1` record with `environment_url`, `build_label`, `deployed_at`, `source`, and `attested_by`; it is captured before S2 and copied into the durable qa-wdio run output.
- The existing Jenkins job `Library_web_report_SeamlessEditing` remains the CI leaf. Its stored identity was verified earlier: report-specific Jenkinsfile, `m2021`, `ReportEditor_seamlessEditing.config.xml`, empty `tcList`, PQ2SM, `tqmsuser`.
- The folder ID already captured by diagnosis is added only to the suite-local `objects.js` bindings; no GUID enters the spec.
- `/ship` is the sole executor for merge, commit, push, PR, Jenkins trigger, and CI verification. The qa-wdio-author successor supplies authoring authority and remains stopped before its external stages.
- S1.2 and S1.3 are complete. S2 remains blocked until a deployment-owner attests a build containing the case 01/06 product fixes.

## Out of scope

- Fixing the two remaining product behaviors or attributing their introducing PRs.
- Removing, skipping, quarantining, or weakening any case.
- Editing source objects, users, Jenkins job configuration, or credentials.
- Merging the PR to `m2021`.
- Adding VERSION, CHANGELOG, or TODOS files; none exists at the web-dossier root.

## Numbered work items

1. **S1.1 — Move all eight spec-local workflow helpers into related page objects without behavior drift** — requirements: R1, R2, R3; completed and verified.
2. **S1.2 — Track the replacement overwrite identity through reopen and failure-safe cleanup** — requirements: R2, R3, R4, R6; completed and verified; packet: `docs/plans/2026-09-21-bcin-9446-wdio-refactor-and-ship.work-items.json#S1.2`.
3. **S1.3 — Pre-register and exhaustively clean every report created by cases 03–07** — requirement: R7; dependency: S1.2; focused specification: `docs/plans/2026-09-21-bcin-9446-created-report-cleanup-hardening.md`.
4. **S2.1 — Re-run the unchanged eight-case contract after the two remaining product fixes reach PQ2SM** — requirements: R2, R4, R6, R7; dependencies: S1.2, S1.3, and RP1.
5. **S3.1 — Ship the reviewed branch and close PR/CI and handoff gates** — requirements: R2, R4, R5, R6, R7.

## Planning readiness reviews

### Cold implementer review

Re-run against S1.2. Review: `docs/plans/2026-09-21-bcin-9446-wdio-refactor-and-ship.cold-review.json`. The folder-API resolver, injectable lookup seam, failure-isolated exact-name cleanup, unified `tsx` runner, and durable receipt producers resolve the execution findings; the approved successor digest remains the only authority prerequisite.

S1.3 review: `docs/plans/2026-09-21-bcin-9446-created-report-cleanup-hardening.cold-review.json`. Bounded initial and distinct-replacement discovery, case 06 receipt-only evidence, post-delete stability, and the five-case parser resolve every material finding.

### Cross-stage contract review

Re-run against S1.2. Review: `docs/plans/2026-09-21-bcin-9446-wdio-refactor-and-ship.cross-stage-review.json`. R4, cleanup identity, executor ownership, runner discovery, and durable artifact identities are aligned across S1.2/S2/S3. No material decision is delegated to the implementer.

S1.3 review: `docs/plans/2026-09-21-bcin-9446-created-report-cleanup-hardening.cross-stage-review.json`. S1.3 is a blocking dependency of S2, R7 reaches S3, and all three stages share the same full cleanup receipt validation core. No material findings remain.

## Stage closure gate hook

The executable closure hook is frozen only after operator approval produces the stage dispatch packet. Until then, `packetSha256` is intentionally unavailable and implementation must not start. The closure implementation will read the packet's literal hook; it will not infer a command from this prose.

## Stages

**Integration branch:** `codex/bcin-9446-report-seamless-editing` in `/Users/xuyin/.codex/worktrees/web-dossier/BCIN-9446-seamless-editing`. Because the current authored baseline is uncommitted, S1 uses this kept worktree after plan approval; no push or PR occurs until S3.

### Stage S1 — Page-object refactor, overwrite identity repair, and created-report cleanup

**Milestone:** The BCIN-9446 spec contains only case setup, actions, and assertions; all eight reusable workflows are page-object APIs; cases 05/07 reopen the replacement identity; and every report-creating case 03–07 pre-registers exact-name cleanup, deletes all created same-name objects, and returns the destination folder to its pre-run count.

**Branch:** `codex/bcin-9446-report-seamless-editing`

**Files touched:** S1.1 files plus S1.2/S1.3 changes in the spec, `objects.js`, `DossierPage.js`, `ReportPage.js`, `LibraryPage.js`, and the ownership/regression test; existing object-management APIs are consumed without modification.

**Work items:** S1.1, S1.2, S1.3

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Ownership contract | the exact pipefail `tsx` ownership/regression command from the index | exit 0; named ownership test passes |
| A2 | Focused lint | exact S1.1 ESLint command from the index | exit 0; no rewrites outside owned paths |
| A3 | Green behavior subset | exact S1.1 WDIO `--tcList` command | exit 0; cases 02/03/04/08 pass |
| A4 | Diff hygiene | `git diff --check` | exit 0 |
| A5 | Replacement identity regression | the exact pipefail `tsx` ownership/regression command from the index | exit 0; distinct exact-name replacement is returned; ambiguity/unchanged identity throws; teardown contract is failure-isolated |
| A6 | Corrected focused browser gate | exact S1.2 pipefail WDIO command and durable inline cleanup-receipt parser from the index | both cases pass; receipts record old/replacement IDs and delete outcomes; zero exact-name matches; post-run count equals pre-run count |
| A7 | Pre-registration and delayed discovery regression | exact S1.3 `tsx` command from the index | exit 0; cases 03–07 pre-register cleanup and delayed no-ID discovery is bounded and verified |
| A8 | Five-case live cleanup gate | exact S1.3 green-case, case-06 receipt-only, and parser commands from the index | 03/04/05/07 pass; case 06 retains its independent product verdict; exactly five cleanup receipts prove stable zero matches and restored counts |

**Verification — eyeball:** none — pure refactor; live browser assertions and the ownership contract are the acceptance evidence.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Spec-local helpers are gone and page-object owners exist | A1 |
| Changed files satisfy WDIO style | A2, A4 |
| Current green user journeys retain behavior | A3 |
| Cases 05/07 reopen and clean up the replacement identity | A5, A6 |
| Every report-creating case is recoverable before creation and leaves no residual | A7, A8 |

### Stage S2 — Product prerequisite and local green

**Milestone:** After S1.3 and the remaining case 01/06 product fixes, the eight-case suite passes on a recorded PQ2SM deployment, produces five valid cleanup receipts for cases 03–07, and writes the durable `/ship` local-green receipts.

**Branch:** `codex/bcin-9446-report-seamless-editing`

**Files touched:** none in this repository unless an approved follow-up changes automation for evidence-backed test defects.

**Work items:** S2.1

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Full selected-case gate | exact S2.1 full regression command | exit 0; passing markers for 01–08; no selected skip |
| A2 | Durable local-green receipt | `/ship` records the full command, exit status, and eight pass markers under the primary qa-skills output root | receipt exists; exit 0; no selected skip/exclusion |
| A3 | Created-report cleanup receipt | exact S2.1 parser command from the index | exactly one valid cleanup row for cases 03–07; stable zero matches and restored counts |

**Verification — eyeball:** none. The exact prompt/filter/shortcut states are blocking browser assertions and Allure result records; the run does not currently capture a dedicated screenshot for every formerly red state.

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All eight cases pass unchanged | A1 |
| The ship workflow has durable local-green authority | A2 |
| Product states match the approved oracles | A1 |
| Full local green leaves no created report residual | A3 |

### Stage S3 — Review, PR, CI, and handoff

**Milestone:** A reviewed `QAC-569;` PR targets `m2021`, its exact branch passes the existing Jenkins leaf with the approved config identity, and the final handoff records the durable ship receipts; the authoring-only qa-wdio successor performs no external action.

**Branch:** `codex/bcin-9446-report-seamless-editing`

**Files touched:** final S1 WDIO/page-object set only.

**Work items:** S3.1

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Static gates | ownership test, focused ESLint, XML validation, `git diff --check` from S3.1 | all exit 0 |
| A2 | Final local green and cleanup | exact S3.1 full regression and cleanup parser commands after merging `origin/m2021` | exit 0; cases 01–08 pass; cases 03–07 emit valid stable cleanup receipts |
| A3 | PR identity | `gh pr view --json url,state,baseRefName,headRefName,title` | state OPEN; base `m2021`; head branch exact; title starts `QAC-569;` |
| A4 | CI identity/result | `/ship` CI receipt for `Library_web_report_SeamlessEditing` | one trigger; SUCCESS; Branch=head; ConfigFile exact; empty `tcList` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Final PR diff | PR Files changed tab | only approved WDIO/page-object/test paths; helpers moved cleanly; no credentials/GUID leakage beyond generated bindings | PR URL + `author-diff.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Final branch is statically and behaviorally green | A1, A2 |
| PR metadata uses required base/head/prefix | A3 |
| Exact PR branch passes the approved CI job | A4 |
| Reviewable diff contains only approved scope | E1 |

## Shipping metadata

- Commit subject: `QAC-569; add report seamless editing WDIO coverage`
- PR title: `QAC-569; add Library report seamless editing WDIO coverage`
- Base: `m2021`
- Head: `codex/bcin-9446-report-seamless-editing`
- Jenkins job: `Library_web_report_SeamlessEditing`
- Config: `ReportEditor_seamlessEditing.config.xml`
- The ship workflow must rerun every verification step. Existing failures cannot be waived.
- After any CI red, do not retrigger the same run; create a fresh qa-wdio-author successor before another CI trigger.

# Handoff — QPO GitHub suspicion and defect refine

## Goal

Find the way to a shipped `qa-plan-orchestrator` change **on the live default generator** (`simplified`): [[GitHub change impact]] (feature PRs and late/fix PRs) is analyzed for [[Change-impact finding]]s the promoted `qa_plan_final.md` must carry as distinct coverage and QE reminders **and [[Automation suggestions]]**. `qa-wdio-author` consumes the e2e half. `defects-analysis` stays independent — QPO does not consume its report. New `comprehensive` runs are refused (narrow deprecation).

Canonical map: [QPO GitHub suspicion and defect refine](../../.scratch/qpo-pr-suspicion-and-defect-refine/map.md). Implementation plan: [docs/superpowers/plans/2026-08-28-qpo-pr-suspicion-and-defect-refine.md](../superpowers/plans/2026-08-28-qpo-pr-suspicion-and-defect-refine.md) (approved 2026-08-28). Scratch index: `.scratch/qpo-pr-suspicion-and-defect-refine/plan.md`.

Motivating miss (example only, not the destination): BCIN-9707 after react-report-editor PR #1676 / BCIN-9488. Feature plan: BCIN-9016.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`
- Just closed: **Stage 8 — qa-wdio-author consumes E2e-coverage suggestions** (PR #803, squashed into `wayfinder/qpo-pr-suspicion-and-defect-refine` as `28250db1d`)
- Next: none — all eight stages are on the integration branch
- Remaining after that: open the integration-branch PR to `m2021` **only when the operator asks**
- Integration branch: `wayfinder/qpo-pr-suspicion-and-defect-refine` (worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-28-53b60e9a`)

## Branch + PR

- Checkout: `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-28-53b60e9a` (worktree root). Integration branch `wayfinder/qpo-pr-suspicion-and-defect-refine` at `28250db1d`.
- Stage 1 PR: https://github.com/xuyin_mstr/qa-skills/pull/796 — MERGED (squash `735624a40`).
- Stage 2 PR: https://github.com/xuyin_mstr/qa-skills/pull/797 — MERGED (squash `a72ef1126`).
- Stage 3 PR: https://github.com/xuyin_mstr/qa-skills/pull/798 — MERGED (squash `d521d7f95`).
- Stage 4 PR: https://github.com/xuyin_mstr/qa-skills/pull/799 — MERGED (squash `6acb2efe9`).
- Stage 5 PR: https://github.com/xuyin_mstr/qa-skills/pull/800 — MERGED (squash `8f3418b4d`).
- Stage 6 PR: https://github.com/xuyin_mstr/qa-skills/pull/801 — MERGED (squash `388e39ed0`).
- Stage 7 PR: https://github.com/xuyin_mstr/qa-skills/pull/802 — MERGED (squash `408777929`).
- Stage 8 PR: https://github.com/xuyin_mstr/qa-skills/pull/803 — MERGED (squash `28250db1d`).
- Integration → `m2021` PR: none yet (plan: only when the operator asks).
- Working tree still has **unrelated** tracked deletions from `main` (`.superpowers/sdd/…`, `output/verification/…`, `output/.gitkeep`, a knowledge-dashboard fixture). Do not commit them.
- Spec-ticket markdown under `.scratch/qpo-pr-suspicion-and-defect-refine/issues/` may still be dirty from wayfinder grilling — do not mix those into a later integration PR unless a glossary line is required.
- Do not implement on `main`, `m2021`, or `wayfinder/qpo-v5-product-replace`.
- Isolated implementer worktrees may still exist (`subagent-01a04843-…` Stage 1, `subagent-01a04afa-…` Stage 2). Leave them; do not `git worktree remove`.

## Environment & ports

- No app/server.
- Durable BCIN-9016 evidence lives on the **primary checkout**, not this worktree’s `output/`:
  - Plan run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-9016/runs/20260818T133723Z-32546e70/`
  - Browser run: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-9016/runs/20260819T054010Z-011416a8/`
  - Defects-analysis tree: `/Users/xuyin/Documents/Repository/qa-skills/output/defects-analysis/` (QPO does **not** read this)
- This origin’s fetch refspec is often `+refs/heads/main:refs/remotes/origin/main` only. `gh pr create` needs `--head <branch>`. Pre-push hook needs `node_modules` (symlink to the primary checkout in a fresh worktree). Fetch integration explicitly: `git fetch origin wayfinder/qpo-pr-suspicion-and-defect-refine`.

## Done (with evidence)

- [x] Spec tickets 01–20 closed (2026-08-28). Evidence: map `## Decisions so far`.
- [x] Implementation plan written and approved (2026-08-28). Evidence: `docs/superpowers/plans/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`.
- [x] Stage 1 automated + E1 confirmed. Merged: PR #796 squash `735624a40`.
- [x] Stage 2 automated + E1 confirmed. Merged: PR #797 squash `a72ef1126`.
- [x] Stage 3 automated + E1 confirmed. Merged: PR #798 squash `d521d7f95`.
- [x] Stage 4 automated + E1 confirmed. Merged: PR #799 squash `6acb2efe9`.
- [x] Stage 5 automated + E1 confirmed. Merged: PR #800 squash `8f3418b4d`.
- [x] Stage 6 automated + E1 confirmed. Merged: PR #801 squash `388e39ed0`.
- [x] Stage 7 automated + E1 confirmed. Merged: PR #802 squash `408777929`.
- [x] Stage 8 automated (this turn, parent on s8 then `/stage-done`):
  - A1 `npx vitest run skills/qa-wdio-author/scripts/test/inputs skills/qa-wdio-author/scripts/test/analyze/driveAnalyze.test.mjs skills/qa-wdio-author/scripts/test/analyze/promoteDraft.test.mjs` — 9 files, 83 passed, exit 0
  - A2 `npx vitest run skills/qa-wdio-author/scripts/test/plan/renderAutomationPlan.test.mjs skills/qa-wdio-author/scripts/test/plan/planDigest.test.mjs` — 2 files, 17 passed, exit 0
  - A3 `npx vitest run skills/qa-wdio-author/scripts/test/inputs/privilegeHide.test.mjs` — 11 passed, exit 0
  - Pre-push core suites: 160 files, 2772 passed
- [x] Stage 8 eyeball E1 confirmed by operator. Artifact: `docs/superpowers/plans/evidence/qpo-pr-suspicion-and-defect-refine/s8-wdio-extract.md`
- [x] Stage 8 merged: PR #803 squash `28250db1d` on `wayfinder/qpo-pr-suspicion-and-defect-refine`

## Remaining (ordered)

1. Open the integration-branch PR to `m2021` **only when the operator asks**. Do not merge it unprompted.

## Deviations

- `decideGeneratorStamp` / `applyGeneratorStamp` default `verb` to `'generate'` so omitted call sites still compile.
- Frozen-bind first-entry comprehensive without receipt now refuses (ticket 17: frozen-manifest is not the door). Test updated in `frozenGeneratorStamp.test.mjs`.
- Stage 1 CLI usage-error test needed `timeout: NODE_TIMEOUT_MS` for the unbounded-exec pre-push gate (`e552b6059`).
- Stage PRs are opened with `gh pr create --base` integration rather than full `/ship` (ship would have targeted main / bumped VERSION). Topology is correct.
- `PR-\d+` is refused as an Operator extra key even though it matches `ISSUE_KEY_RE` (ticket 11: PR numbers are usage errors).
- `preparePhase1KeyInventory` fail-closed throws when `task.frozen_evidence` is set and `operator_extra_keys` is already non-empty (belt-and-suspenders; stamp-apply still refuses only **new** keys).
- `operator_extra_keys` is not on `defaultTask` (workflowState round-trip byte pin). Missing is `[]`.
- Extra-key `--exclude-defects` inventory test uses a non-finite `created` string so the type filter actually fires. Pre-existing: `classifyTreeByCutoff` ignores `--exclude-defects` when `--as-of` has a finite created date.
- Stage 3 recapture uses run-dir-root handshake files (`refine_<family>_<featureId>_output.md`) instead of context artifacts as `runSingleAgent` `outputFile`, because copy-and-leave-in-place would short-circuit readiness. Recapture-round sidecar `refine_recapture_<featureId>.json` also lives at run-dir root so identical Jira+GitHub bytes can still `REFINE_NOOP`. Sidecar is cleared only when the refine session terminates without `OrchestratorSpawnSignal` (decision halt, noop-after-wiki, commit-after-wiki).
- Stage 3 split I/O leaves under `scripts/lib/refine/`: `refineRecaptureRound.mjs`, `refineEvidenceSnapshot.mjs`, `refineFailedLook.mjs`, `refineInventoryRefresh.mjs`.
- Stage 4 mint of the two-row BCIN-9016-shaped fixture also produces extra fallback/oracle atoms from other PR-1655 clauses. Prototype pin is the five stub kinds/subjects, not an exclusive row set. Consumption `covers` may also list the Truthy Last Updated leaf.
- Stage 4 `livePlanContract.test.mjs` `git show` of recorded `planContract.mjs` uses `timeout: SMALL_BINARY_TIMEOUT_MS` (unbounded-exec gate).
- Live wrap leaves recorded `plan_validation.json` as recorded `validateDynamicPlan` output; `task.dynamic_state.validation` is the live union so merged+unmet CIF rows route review.
- Stage 5 also edited `refineDispositions.mjs` (not on the plan’s short file list) so the shape gate requires `steps` on same-title supersede the same way `add` does. Different-title supersede still does not require `steps`. `deriveChangeImpactForRun` I/O is covered by assemble’s missing-task/spine/traceability path rather than a dedicated temp-dir loader test.
- Stage 6 `formatWarnFindingsCardText` lives on `promotedWarnFindings.mjs` so Feishu and Teams share heading/bullet bytes. `loadPromotedWarnFindings` is the shared I/O helper on `buildQaPlanFeishuCard.mjs`; `notifyTeams` takes optional 6th arg `runDir`. Comprehensive stamp omits before parse (even if warn rows are present). E1 JSON includes a pending-review element so placement vs that nag is visible. Phase 7 `notification_pending` throw-path test is the A2 sibling `notify.warnFindings.test.mjs`.
- Stage 7 extra domain leaves (`githubRepo`, `unitFunctions`, `unitCases`, `e2eSurfaces`, `e2eTransitions`, `automationGaps`, `rewritePlans`) as the plan allowed when a file would mix or exceed 200 lines.
- Live mint phrases `transition` / `cases` from GitHub cells and spine values that implicate via token overlap; it does not invent prototype-20 prose such as `first Library open of a grid report`. Filter vs selector mint when those strings (or distinctive tokens length ≥ 5) appear in `surfaces` / `changed_condition`. E1 look uses prototype-shaped rows through the renderer.
- `assembleRefinedPlan` no-change test now expects both CIF and Automation empty-state inserts on inferred simplified.
- Stage 8 `proseArgv` uses its own heading-bearing plan (`qa_plan_folder_filter.md`) rather than sharing the SQL View freeze. `objects` is `[target-folder]`; two `binding_requirements` stay planner-owned.
- Stage 8 1:1 match stayed in `e2eSuggestions.mjs` (157 lines).
- Stage 8 regenerated generic-v2 s2 automation-plan + s3 author goldens so they match the new `tc-shape` freeze (`docs/evidence/qa-wdio-author-generic-v2/s2|s3`).
- SQL View Library row uses transition `keep report SQL View coverage` and `fixture_role` `SQL View report`, so the freeze is grammar-legal while keeping those substrings.
- Missing extract at `confirmPlan` renders zero Skips (analyze already 1:1-checked). Missing extract at `promoteDraft` is fail-closed.
- Left `extra-key.json` / `invalid-path.json` on the old purpose so schema-first extra-key tests stay unchanged.
- `/stage-done` Case B would open the integration→`m2021` PR; the plan and this workstream override that: open only when the operator asks.

## Awaiting human confirmation

- none

## Gotchas & landmines

- **Do not commit unrelated deletions** (`.superpowers/sdd/…`, `output/verification/…`).
- **QPO does not ingest defects-analysis.**
- **Do not port frozen’s classifier onto live.** Ticket 06 / Stage 2 parser is `githubTraceability.mjs`; frozen catalog stays `classifyGithubPullRequest`.
- **Do not retune recorded v5 `planContract.mjs` or boilerplate SHA.**
- **Do not “fix” golden-backtest-v1 `--generator comprehensive`.**
- **`skip: —` means will author** (ticket 20). Do not invert.
- Stage 3 recapture **copies** (does not rename) artifacts to `*_pre-refine_<ts>` and leaves `context/` in place; a failed look restores and never classifies as `legitimately_empty`. Do not clear the recapture sidecar before the wiki hook — wiki spawn resume would start a new recapture round.
- Stage 4 CIF is **derived by script** (`scripts/lib/changeImpact/` mint/score/render + `generator/changeImpactWrap.mjs`). Live extra contract is `livePlanContract.mjs`. Do not teach recorded analyze/draft prompts.
- Stage 5: derive CIF **after** dispositions apply so `covers` pointers resolve against the new bodies. Mint gone drops the table row only — do **not** auto-delete covering scenarios. Same-title `supersede` (`target_title === scenario_title`) replaces the body in place; other duplicate titles still throw `REFINE_APPLY_AMBIGUOUS_TITLE`. Frozen-bound Refine does not rebuild from a new search. Unstamped finalized Refine that Stage 1 inferred as `simplified` **inserts** the heading if missing (ticket 17 Q8). Same-title supersede is **not** an audit removal.
- Stage 6: parse the **promoted** `## Change-impact findings` table. Do not re-mint at notify time. `block` never appears (Phase 7 did not promote). `covered` + `state: open` is silent. Unparseable table fails Feishu send (`notification_pending`), never omit-and-send. `--refine` still does not notify. Stamped-comprehensive leftovers omit the warn element.
- Stage 7: new domain `scripts/lib/automationSuggestions/` (not CIF). Always-present `## Automation suggestions` after Journey Synthesis Table with both `###` (unit then e2e) or empty-state sentences. Never `* <P#>`. Never `REQUIRED_LAYERS`. Missing product tests / missing WDIO are **not** `blocking_gap`; missing/malformed headings and cells are. Any unit-test path silences **all** unit rows for that `change_id`; WDIO/Playwright/e2e paths do not count. CIF OOS does not waive the unit reminder. Justified Library CIF OOS **drops** the Library e2e row. Global consumption lock cannot suppress `authoring`. Live mint phrases from GitHub/spine token overlap; E1 look used prototype-shaped rows through the renderer.
- Stage 8: extract `### E2e-coverage suggestions` **before** planner spawn. Missing unit `###` does **not** halt. Purpose grammar is byte-equal. `skip: —` means will author. Operator request cannot slice the Library set. First-wins `--qa-plan` unchanged. Privilege-hide detector unchanged. Leftover comprehensive plans are not a silent fallback. Extract path is `context/e2e_coverage_suggestions.json`. Header+separator with zero data rows is unparseable; an all-em-dash *data* row would currently classify as Library (`—` is truthy) — QPO mint never emits that.
- Pre-push: `lib/tests/unbounded-exec.test.mjs` fails if a new `spawnSync` lacks a measured timeout from `test-support/childTimeouts.mjs`.
- `gh pr create` needs `--head <branch>` when the origin fetch refspec is main-only.

## Next command to run

```
# All eight stages are on the integration branch.
# Open the integration → m2021 PR only when the operator asks.
# Do not merge it unprompted.
```

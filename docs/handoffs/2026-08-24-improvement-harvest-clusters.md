# Handoff — improvement harvest clusters

## Goal

Chart, then ship, the recurring significant clusters from seven `improvement_suggestions.md` files (four `qa-browser-test`, three `qa-plan-orchestrator`). Two Wayfinder maps. Skill code only. Decisions first; implementation after the spec tickets on each map, on separate branches from `main`.

Canonical maps:

- [qa-browser-test harvest clusters](../../.scratch/qbt-improvement-clusters/map.md)
- [qa-plan-orchestrator harvest clusters](../../.scratch/qpo-improvement-clusters/map.md)

Source harvests (primary checkout `output/`, not a managed clone):

- `output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/improvement_suggestions.md`
- `output/qa-browser-test/BCIN-9016/runs/20260819T054010Z-011416a8/improvement_suggestions.md`
- `output/qa-browser-test/BCIN-9122/runs/20260821T040200Z-1157f3eb/improvement_suggestions.md`
- `output/qa-browser-test/BCVE-8232/runs/20260820T052031Z-d64ac66c/improvement_suggestions.md`
- `output/qa-plan-orchestrator/BCED-5250/runs/20260818T092607Z-4a36467e/improvement_suggestions.md`
- `output/qa-plan-orchestrator/BCIN-9016/runs/20260818T133723Z-32546e70/improvement_suggestions.md`
- `output/qa-plan-orchestrator/BCVE-8232/runs/20260819T053939Z-744b751c/improvement_suggestions.md`

## Branch + PR

- Tracker-artifact branch: `wayfinder/improvement-harvest-clusters` from `main` @ `e301271be`. Maps, `CONTEXT.md`, and this handoff. Do not implement product code on it.
- Tracker worktree (use this, not the primary checkout): `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-improvement-harvest-clusters`. Primary checkout is on `main`.
- Intended implementation branches (not created yet): `wayfinder/qbt-improvement-clusters` and `wayfinder/qpo-improvement-clusters`, both from `main` (or from this tracker branch once merged).
- PR: none yet.
- Do not implement on `main`, `wayfinder/qpo-v5-product-replace`, or `wayfinder/qpo-v5-frozen-replay`.

## Environment & ports

- Primary checkout: `/Users/xuyin/Documents/Repository/qa-skills`. Durable runs live under that tree’s `output/`. A Grok/Codex/Claude managed clone is not the data root.
- Tracker: local markdown (`.scratch/<effort>/map.md` + `issues/NN-*.md`). `Status: open|claimed|resolved`. `Blocked by: NN`. Frontier = open, unblocked, unclaimed; first by number wins.
- Consult every session: `CONTEXT.md`, the map `## Notes`, `skills/qa-browser-test/SKILL.md`, `skills/qa-plan-orchestrator/SKILL.md`, ADR 0025, ADR 0029, `docs/superpowers/specs/2026-04-23-strategy-test-cost-recording-design.md`.
- Tests when implementation starts: `npx vitest run` for the touched modules; `npm test` before commit. No app ports.
- Origin fetch tracks `main` only. `gh pr create` needs `--head <branch>`.

## Done (with evidence)

- [x] Destination locked (operator form, 2026-08-24) — two maps; decisions then ship; recurring significant clusters only; skill code only; keep v1 nested `cost_report` stage rows; dispatch gate; C3 allowlist in qa-browser-test; commit + Stage 5 overlap (not a 5-wide-from-01 rewrite); trim prompts without `cache_read`; run-scoped skip plus real `knowledge_save`; QPO ask-once at Phase 0 with no inference; lint v5 draft and keep bans; honor `needsFuse`; honest simplified cost rows; implement from `main` on the two `wayfinder/*-improvement-clusters` branches.
- [x] Maps + tickets written under `.scratch/qbt-improvement-clusters/` and `.scratch/qpo-improvement-clusters/` (on the tracker branch / worktree, not `main`).
- [x] Glossary: **Run-level usage**, **Dispatch gate**, and **Lifetime allowlist** in `CONTEXT.md`. **Run-level usage** sharpened after ticket 04: Grok inherit counts are estimated; USD omitted when the dispatched model has no rate.
- [x] [What matrix status does the dispatch gate assign?](../../.scratch/qbt-improvement-clusters/issues/05-what-matrix-status-does-the-dispatch-gate-assign.md) — `Status: resolved`. Charter / forbade-create → `out_of_scope` (`CHARTER_EXCLUDED` / `FIXTURE_CREATE_FORBIDDEN`). Missing slot → `unsupported` (`MISSING_ENV_SLOT`, v3 `unavailable`). Orchestrator writes `result.json` + `meta.json`. Fail closed only on a closed-list operator/CLI token. Stage 5 never stamps `created` with a null id. Not an [[Unsupported execution unit]].
- [x] [What Run-level usage contract replaces opus estimates?](../../.scratch/qbt-improvement-clusters/issues/04-what-run-level-usage-contract-replaces-opus-estimates.md) — `Status: resolved`. `estimated_chars_div_4`; model from parent-attested receipt; attempt-prompt fallback; never clobber a good sidecar; USD `unmeasurable` without a rate row; one estimator (drop `estimated_backfill`); lookup miss leaves sidecar absent (`missing_keys`); dispatch-gate units excluded from expected keys and backfill; suggester reads `run_usage.json` + Cost Summary; drop mandatory nested `not_reported` flag and suggester `## Usage`. No product code.
- [x] [Which lifetime signatures ship in the C3 allowlist?](../../.scratch/qbt-improvement-clusters/issues/06-which-lifetime-signatures-ship-in-the-c3-allowlist.md) — `Status: resolved`. Twelve-rule qa-browser-test [[Lifetime allowlist]]; leftover-`ab` `preDefined` allowlisted; googlesheets / Share / `instances/save` stay visible; identityToken 401 collateral accepted; Stage 8 plus writer contract (named `result.json` fields; no `defect_candidates[]`; triage counts only); T1 stays separate; no `/api/objects/`; no status/method matcher; no product code. Operator confirmed rounds 1–2.
- [x] Four research tickets resolved; findings copied into `.scratch/*/research/` from isolated worktrees (do not depend on those worktrees surviving):
  - [Why did harvest runs go 1-wide then 5-wide?](../../.scratch/qbt-improvement-clusters/issues/01-why-harvest-runs-went-1-wide-then-5-wide.md) — no warmup prefix; BCED/BCIN-9016 flipped `QA_BROWSER_LANES` mid-run; BCVE/BCIN-9122 were 5-wide from unit 01. Branch `research/qbt-lane-width-harvest` (`0bc1dadc`) in worktree `subagent-01a031a0-a194-7562-a63b-d3c1d5d14d11`.
  - [What token fields can Grok inherit report into Run-level usage?](../../.scratch/qbt-improvement-clusters/issues/02-what-token-fields-can-grok-inherit-report.md) — no child meter; stamp model from the receipt; `prompt_not_found` is a late re-commit after batch-file overwrite. Branch `research/qbt-grok-usage-fields` (`4e522105`).
  - [Which C3 titles are lifetime noise across the four harvest runs?](../../.scratch/qbt-improvement-clusters/issues/03-which-c3-titles-are-lifetime-noise.md) — 802/1173 surviving rows; twelve `applyAllowlist` rules. Branch `research/qbt-c3-lifetime-titles` (`c20a06bc`).
  - [What usage signals do v5/5b Grok inherit children emit today?](../../.scratch/qpo-improvement-clusters/issues/01-what-usage-signals-do-v5-inherit-children-emit.md) — no real tokens; dual `phase_v5_*` + ablation wall clock; ghost `phase4b` estimate. Branch `research/qpo-v5-inherit-usage-signals` (`1c9d5b14`).
- [x] No product code, no tests run this session (planning only).
- [x] [When is scenario_end committed, and what envelope timeout unblocks a silent child?](../../.scratch/qbt-improvement-clusters/issues/07-when-is-scenario-end-committed.md) — `Status: resolved`. Commit on valid `output_path` (not child return). [[Silent-child stall]] 45 min on that file only, then redispatch / `RETRY_EXHAUSTED`. Slot-fill. Stage 5 overlap on `o1`..`oN` as default user. I-Server stays fog. Glossary headword in `CONTEXT.md`. No product code.
- [x] [What stays in the executor preamble vs the per-unit stub?](../../.scratch/qbt-improvement-clusters/issues/08-what-stays-in-the-executor-preamble.md) — `Status: resolved`. One concatenated `task` (no `cache_read`). [[Executor preamble]] vs [[Per-unit stub]]. GAP-2607 token-gated as a whole block. Screenshot hop is orchestrator glue. Output skeleton. Leftovers not a stub field. Run-dir as an allowed root stays fog. Glossary headwords in `CONTEXT.md`. No product code.
- [x] [What is the run-scoped skip stamp, and what makes knowledge_save a real stage?](../../.scratch/qbt-improvement-clusters/issues/09-what-is-the-run-scoped-skip-and-knowledge-save-contract.md) — `Status: resolved`. [[Proven-absence stamp]] registry (`known_absences.json`); Pause rule only; pause-only skip-spawn (`PROVEN_ABSENCE`); mixed drop+inject; `knowledge_save` stays finalize; force-promote three classes vs git HEAD; [[Capture failure]] is instrumentation. Glossary headwords in `CONTEXT.md`. No product code. QBT spec tickets on this map are all closed.

## Remaining (ordered)

Wayfinder: one grilling/task ticket per session; research already done. Claim (`Status: claimed`) before any work. Parent stays orchestrator; implementers write code only after that map’s spec tickets close. Work in the tracker worktree for HITL tickets, not the primary checkout.

1. **Next session (QPO frontier):** claim and grill [What does an honest simplified cost_report contain?](../../.scratch/qpo-improvement-clusters/issues/02-what-does-an-honest-simplified-cost-report-contain.md) (`Status: open`, unblocked by research 01). Then open: [Does undeclared feature-type halt before run-dir mint?](../../.scratch/qpo-improvement-clusters/issues/03-does-undeclared-feature-type-halt-before-run-dir-mint.md), [Does missing jszip refuse to mint?](../../.scratch/qpo-improvement-clusters/issues/04-does-missing-jszip-refuse-to-mint.md), [Does executable-steps failure at v5 draft halt or repair?](../../.scratch/qpo-improvement-clusters/issues/05-does-v5-draft-lint-halt-or-repair.md), [On needsFuse, fuse-dispatch or skip with the existing path?](../../.scratch/qpo-improvement-clusters/issues/06-on-needs-fuse-fuse-dispatch-or-skip.md).
2. **QBT implementation (unblocked, separate branch):** `wayfinder/qbt-improvement-clusters` from `main` via `implementer` children. TDD. Do not start from dirty `main`. Do not implement on this tracker branch. Slices: [[Lifetime allowlist]] (Stage 8 + writer contract); [[Silent-child stall]] + Stage 5 overlap + slot-fill; [[Executor preamble]] trim + GAP-2607 gate + screenshot hop glue; [[Proven-absence stamp]] + `knowledge_save` force-promote + [[Capture failure]].
3. **QPO implementation** after that map’s spec tickets close: `wayfinder/qpo-improvement-clusters` from `main`.

## Deviations

- Destination grilling said missing Environment Pool slots become `out_of_scope`. Ticket 05 overrode that: missing slot is result-status `unsupported` (`MISSING_ENV_SLOT`). `out_of_scope` stays the operator-scope bucket (`--scenario` freeze, charter, forbade-create). Operator confirmed in round 1 of that ticket.
- Harvest “serial prefix then 5-wide” is not a scheduler feature. Research 01: process-env `QA_BROWSER_LANES` flips (two runs) or 5-wide from unit 01 plus inter-wave idle (two runs). Map already left “force 5-wide from 01” out of scope.
- Harvest `prompt_not_found` on first-of-wave is a **late re-commit** after `spawn_manifest_exec_batch.json` overwrite, not a first-commit miss (research 02, BCIN-9016 scenario-10/15/20).
- Nested strategy-test `cost_report.json` zeros are the 2026-04-23 v1 contract, not a failed merge. Do not reopen per-stage tokens on those rows.
- Harvest 5250 asked to drop [[Lifetime allowlist]] matches before `defect_candidates[]` serialization. Ticket 06 locked Stage 8 plus writer contract instead; pre-serialization stays fog.
- Harvest BCVE-8232 asked to make `knowledge_save` a real stage by applying the sync report or spawning. Ticket 09 kept script finalize (mid-run `sync-findings` is already the writer) and defined “real” as force-promote of three classes against git HEAD plus `promotion_summary`. No author spawn.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Refer to maps and tickets **by title**, not `#05`. Wayfinder index is the map; the answer lives only on the ticket.
- Work in `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-improvement-harvest-clusters`. The primary checkout is on `main` and does not have these tracker files.
- **Run-level usage** = run-root `run_usage.json`. Nested `strategy-test/<KEY>/cost_report.json` stage rows stay timing-only in v1. `_Avoid_` copying `run_usage` onto every stage row. Contract: [What Run-level usage contract replaces opus estimates?](../../.scratch/qbt-improvement-clusters/issues/04-what-run-level-usage-contract-replaces-opus-estimates.md).
- **Dispatch gate** writes a synthetic result. Missing `result.json` still becomes `blocked` (SKILL.md). Kind 3 `unsupported` is not an **Unsupported execution unit** (those are non-browser Surface-coordinate rows).
- v3 `failure_kind` is a propagation directive. Missing-slot uses `unavailable` (propagates nothing). Do not use `fixture` (fans out) or `environment` (pauses the run).
- Grok inherit children have **no token meter**. Receipts are identity (`runtime`/`model`, `profile_digest: ""`). QBT [[Run-level usage]] is `estimated_chars_div_4` with `model` from the parent-attested receipt; USD is `unmeasurable` without a rate row (do not `fallback_opus` under Grok). One estimator — drop `estimated_backfill`; a lookup miss leaves the sidecar absent. Dispatch-gate units: no `usage.json`, not `missing_keys`. `improvement-suggester` reads `run_usage.json` + Cost Summary, not nested zeros. QPO v5 analyze/draft have no `USAGE_REPORTING_INSTRUCTION`; phase5b already has it and still emits zeros. Fail-closed `## Usage` cannot invent Grok counts. Do not put Usage inside `coverage_brief.json` or `qa_plan_final.md`.
- `aliasV5Draft` copies the v5 plan to `drafts/qa_plan_phase4b_r1.md` so Phase 4.5 can find a draft. `costHookBridge` then estimates a ghost `phase4b` row on `simplified`. Honest cost_report must drop that row, not the alias file.
- `phase_v5_analyze` and `evidence_analysis` (and draft / `plan_generation`) double-open the same wall interval. One LLM call, two cost rows today.
- ADR 0025: ask-once, **no inference** of `feature_type` from Jira. Complete parity-map shard still auto-applies. BCED-5250 / BCIN-9016 / BCVE-8232 have no committed shards. Moving the halt to Phase 0 is in-scope; inferring type is out of scope.
- Executable-steps bans stay (no `SaveToFullJSON` allowlist in action steps).
- [[Lifetime allowlist]]: `applyAllowlist` cannot match HTTP status. Do not use `{ urlPattern: '/api/objects/' }` (swallows persist-fail `type=3`). Fingerprints keep full URLs — ship host/path/message rules, not a fingerprint catalog. Stage 8 still passes `allowlist = []` until implementation. T1 `{ urlPattern: '/telemetry/' }` stays separate. Do not write suppressed signal bodies into `defect_candidates_triage.json`. Writer Inputs must name `result.json` fields so `defect_candidates[]` is not authoritative. Contract: [Which lifetime signatures ship in the C3 allowlist?](../../.scratch/qbt-improvement-clusters/issues/06-which-lifetime-signatures-ship-in-the-c3-allowlist.md).
- Leftover project `ab` as a C3 title is on the [[Lifetime allowlist]]. Recovery as a strategy-test topic stays fog. Do not provision `tec-l-1183620`.
- Isolation research worktrees under `~/.grok/worktrees/repository-qa-skills/subagent-*` are disposable. Findings were copied into `.scratch/*/research/`.
- Do not add `.codex/config.toml` or `output.tar.gz` (unrelated untracked on `main`).
- Parallel sessions may claim different unblocked tickets. Claim first.
- **Silent-child stall** ≠ [[Dispatch envelope]]. Stall watches `output_path` only (not screenshots/`scratch/`). Slot-fill: `QA_BROWSER_LANES` is a concurrency cap; `BATCH_IN_FLIGHT` must not pin the next unit. Stage 5 overlap uses `qa-<run>-o1`..`oN` as `QA_LIBRARY_DEFAULT_USER`, never `wN`. I-Server login wall stays fog. Contract: [When is scenario_end committed, and what envelope timeout unblocks a silent child?](../../.scratch/qbt-improvement-clusters/issues/07-when-is-scenario-end-committed.md).
- **Executor preamble** ≠ a bare “preamble” ([[Common Setup block]]). One concatenated `task`; no `cache_read`. GAP-2607 is token-gated (`\bselectors?\b` / FilterBox / Panel Selector / AM Selector / Parameter Selector), all three dossiers together, miss → omit. Screenshot hop is orchestrator glue: write `<sessionOwner>/.playwright-cli/<unitId>/NNN-slug.png`, cite canonical, copy preserving names; do not try the run-dir. Run-dir as an allowed root stays fog. Leftovers are not a stub field. Contract: [What stays in the executor preamble vs the per-unit stub?](../../.scratch/qbt-improvement-clusters/issues/08-what-stays-in-the-executor-preamble.md).
- **Proven-absence stamp** ≠ [[Dispatch gate]]. File is run-root `known_absences.json`. Pause rule only (GS / I-Server stay fog). Match the dispatched body, not titles. Skip-spawn is `fail` / `UI_CONTROL_ABSENT` / `PROVEN_ABSENCE`, not `out_of_scope`. Mixed units drop Pause-family checks; inject-only is not enough. In-flight same-wave peers are not cancelled. `knowledge_save` is still script finalize (no spawn); force-promote three classes against git HEAD, not the working tree. [[Capture failure]] does not fail the unit. Contract: [What is the run-scoped skip stamp, and what makes knowledge_save a real stage?](../../.scratch/qbt-improvement-clusters/issues/09-what-is-the-run-scoped-skip-and-knowledge-save-contract.md).

## Next command to run

```
# Cold start: tracker worktree, not the primary checkout (that is on main).
# QBT ticket 09 is resolved. QBT spec tickets are closed. Next HITL is QPO ticket 02.
# Do not implement on this tracker branch. Do not work on main.
cd /Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-improvement-harvest-clusters
git status -sb
# Then: /wayfinder  (map = .scratch/qpo-improvement-clusters/map.md)
# Claim .scratch/qpo-improvement-clusters/issues/02-what-does-an-honest-simplified-cost-report-contain.md
```

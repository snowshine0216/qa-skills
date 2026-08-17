# Handoff — QPO v5 frozen replay

## Goal

Lock a go/no-go on whether Dynamic-template-v5 can later become a Frozen-evidence substitute for the Current QPO pipeline, by replaying v5 against the already-frozen golden-backtest-v1 evidence for BCVE-6124, BCFR-4963, and BCED-5432 and scoring those plans with the same Plan-quality score judges. If go, leave a replacement-boundary spec. This effort runs the replay and score; it does not merge v5 into production.

Canonical map: [Dynamic-template-v5 frozen replay go/no-go](../../.scratch/qpo-v5-frozen-replay/map.md).
Approved plan: [Replay campaign stack (tickets 15–18)](../superpowers/plans/2026-08-17-qpo-v5-frozen-replay.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-17-qpo-v5-frozen-replay.md`
- Just closed: **Stage 3 — `bind`, pointer lock, `operator-close`** (PR #729, squashed into `wayfinder/qpo-v5-frozen-replay` as `99832285`)
- Next: **Stage 4 — Reduced-generator evaluate seam**
  - Milestone: "`evaluate --campaign dynamic-template-v5-replay --case --lane unified --trial --attempt` opens `generator-binding.json`, re-runs `verifyRun` on the snapshot, and emits official-path exact checks named `generator_completeness` / `generator_receipts` instead of `phase_completeness` / `model_receipts`. golden-backtest-v1 still requires `qpo_completed` / `qpo-binding.json`."
- Remaining after that: Stage 5 — Report additive. Then Case-gated early stop and ticket-19 `go-no-go.md`.
- Integration branch: `wayfinder/qpo-v5-frozen-replay` (worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`)

## Branch + PR

- Branch: `wayfinder/qpo-v5-frozen-replay` (worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`)
- PR: none to `m2021` / `main`. Stage 3 PR #729 is merged into the integration branch.
- Latest integration commit: `99832285` (`feat(qpo): Stage 3 bind, pointer lock, and operator-close (#729)`). Decision tickets 01–19 are resolved. Stage 4 not started.

## Environment & ports

- Worktree root: `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`
- Primary checkout output (read and write durable runs here, never worktree `output/`): `/Users/xuyin/Documents/Repository/qa-skills/output/`
- Baseline campaign: `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- Replay campaign output: `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`
- Live v5 generate writes: `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/runs/dynamic-template-v5-replay-<CASE>-t<N>-a<M>/`
- Tracker: local markdown under `.scratch/qpo-v5-frozen-replay/`
- No services or ports required until a replay is actually run. Dashboard for existing runs is `http://127.0.0.1:4317/` if needed.
- Consult every session: `CONTEXT.md` (Plan-quality and reduced workflows), `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`, `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/README.md`, `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md`, `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md`.
- Parent stays orchestrator. Code slices go to an `implementer`. One stage per `/stage-done`.

## Done (with evidence)

- [x] Named the destination and charted the map — evidence: `.scratch/qpo-v5-frozen-replay/map.md`.
- [x] Resolved decision tickets 01–19 — evidence: each issue `Status: resolved`; sibling `campaign.json` and `bars.json` minted.
- [x] Approved implementation plan — evidence: plan `Status: Approved on 2026-08-17`.
- [x] Closed Stage 1 — Input adapter and `--feature` — evidence: PR #727 merged as `748e7ffc`.
- [x] Closed Stage 2 — Additive projector — evidence: PR #728 merged as `c589fa24`.
- [x] Closed Stage 3 — `bind`, pointer lock, `operator-close` — evidence:
  - A1 this turn: `npx vitest run …/cliArgs.test.mjs …/replayBind.test.mjs …/replayOperatorClose.test.mjs` → 21 passed, exit 0
  - A2 this turn: `npx vitest run …/portableFrozenCorpus.test.mjs` → 18 passed, exit 0; lock without `source_campaign` still requires `campaigns/<id>/frozen-inputs`
  - E1: `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/s3-binding.json` (binding beside `generator/`; plan + lock + five `verifyRun` inputs; no live v5 path; no `qpo-binding.json`)
  - Merged PR #729 into `wayfinder/qpo-v5-frozen-replay` as `99832285`
  - `wc -l`: `replayBind.mjs` 156, `replayOperatorClose.mjs` 18, `replayPointerLock.mjs` 32, `campaignCli.mjs` 251 (dispatch +4), `productionRuntime.mjs` 225 (wire +2)

## Remaining (ordered)

1. Stage 4 — Reduced-generator evaluate seam.
2. Stage 5 — `report` additive per-case block.
3. Run Case-gated early stop: BCVE-6124 → BCFR-4963 → BCED-5432. Evaluate Trial *n* before generating Trial *n+1*.
4. When the cohort verdict exists, author `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md` per ticket 19.
5. On go / go-with-caveat only, graduate a sibling ticket for `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/replacement-boundary.md`.

Still fog (not tickets): replacement-boundary responsibilities after scores land. Do not invent that spec in `go-no-go.md`.

## Deviations

- Charting and the first grilling session began as uncommitted work on `main` in this worktree. Isolation onto `wayfinder/qpo-v5-frozen-replay` is done (`4c0b2047`).
- Research agents wrote on isolated worktrees. Findings live in `.scratch/qpo-v5-frozen-replay/research/`.
- Map Notes override Wayfinder’s plan-only default: replay and score are in this effort. Shipping the substitute is not.
- Stage 1 `armExecution.mjs` grew 203 → 210 lines from passing `snapshot.feature_id` into existing helpers. No new functions. Plan said do not grow that file; the extra seven lines are the required `--feature` wiring.
- Stage 2 added a duplicate-`operator_closed` test that the numbered plan list did not name. Shared evaluation events after `evaluation_started` still return existing `qpo_completed` / `terminal` stages (plan: do not change those).
- Stage 2 and Stage 3 PRs were created with `gh pr create --base wayfinder/qpo-v5-frozen-replay` rather than full `/ship`, so the PR would not target `m2021` / `main`.
- Production `leaseFor.terminalEventExists` still only treats `qpo_paused` / `qpo_halted` / `qpo_completed` / `terminal` as releasable. After a successful bind, `generator_completed` is not on that list, so `replayBind` drops the attempt lease via `abort()`. Changing the list would grow `productionRuntime.mjs` past the Stage 3 wire line.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Do not say “dynamic workflow” for v5. That name is the BCFR-4963 product path. Use **Dynamic-template-v5**.
- **Trial** is the scored generate-and-evaluate identity. Do not call it a repeat or add a canary/pilot. An attempt is a retry inside a trial.
- Do not rerun the Current QPO pipeline. Baseline is the existing scored golden-backtest-v1 trials.
- Do not recapture Jira / Confluence / GitHub / Figma / wiki / XF.
- Do not point recorded v5 `prepare` at golden-backtest-v1. Defaults stay pinned to BCIN-8194 and source SHA `494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0`. Replay calls parameterized `prepare` with `--source-run-dir`, `--feature <CASE>`, and `--expected-source-sha` from the adapter receipt. Do not call recorded `prepare` without `--feature` — that writes the published BCIN-8194 tree.
- Adapter CLI: `node skills/qa-plan-orchestrator/benchmarks/plan-quality/scripts/adapt-replay-source-run.mjs --case <CASE>`. Library is `adaptReplaySourceRun({ caseId, repoRoot, outputRoot })`. Tests inject `outputRoot`; production CLI uses `createProductionOutputPolicy({ campaign: 'dynamic-template-v5-replay' })` so writes land on the primary checkout.
- Do not retune v5 prompts, gates, router, four-call ceiling, required six families, or ablation-v4 matchers. Ticket 09 locked Lock witnesses only.
- Do not use `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/frozen-inputs/` as adapter input — BCVE wiki staging still has credentials. Adapter reads the tracked corpus plus `trial-1.manifest.json`.
- Do not copy a trial’s `qpo/xf_audit.json`. Locked XF is empty `xf_knowledge.json`; the witness is run-root `xf_audit.json`.
- Do not mint a synthetic 14-phase `qpo-binding.json`. Do not score under `--campaign golden-backtest-v1`.
- Replay campaign id is `dynamic-template-v5-replay`. Durable writes go to `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`. Pointer-read golden-backtest-v1 Frozen evidence; do not copy `frozen-inputs` under the new campaign id.
- This worktree’s `git status` also shows large unrelated deletions (`output/`, `.superpowers/sdd/…`) and untracked `output.tar.gz` / `.codex/config.toml`. Do not stage those with this workstream.
- Per-case Golden recall baselines (pooled): BCVE-6124 0.587, BCFR-4963 0.348, BCED-5432 0.589. Floors/caps/maxima live in `campaigns/dynamic-template-v5-replay/bars.json`.
- Similarity bar miss → no-go. Cost bar miss → go-with-caveat. Case score is three-trial pooled only. Operator close is no-go with no Case score.
- **Case-gated early stop** is BCVE-6124 then BCFR-4963 then BCED-5432. Evaluate Trial *n* before generating Trial *n+1*. Do not treat the first case as a canary.
- Projector (Stage 2, merged): `applyReplayEvent` in `replayProjection.mjs` is composed at the top of `projectEvent`. `generator_bound` may be the first event (no `attempt_started`). `generator_completed` requires matching `binding_digest`. `operator_closed` is Trial-scoped on `state.trials[case/lane/trial]` and refuses later `generator_bound` for any attempt of that Trial. qpo-only journals must not grow an empty `trials` key. Do not reuse `qpo_bound`, `qpo_completed`, `attempt_terminal`, or `operatorDecision`.
- Pointer lock (Stage 3, merged): first successful `bind` writes `inputs.lock.json` with `campaign_id: dynamic-template-v5-replay` and `source_campaign: "golden-backtest-v1"`. `assertRoot` accepts `portableCorpusRoot(source_campaign)` when that field is present. A lock without `source_campaign` still requires `campaigns/<this id>/frozen-inputs`. Do not copy the corpus.
- `bind` (Stage 3, merged) derives `output/qa-plan-orchestrator-dynamic-template-v5/<CASE>/runs/dynamic-template-v5-replay-<CASE>-t<N>-a<M>/` from the five-tuple. No `--run-dir`. Refuse if the Trial has `operator_closed`, if that five-tuple is already bound, if the live run dir is missing, or if `qa_plan_final.md` plus `run.json`, `task.json`, `source_snapshot.json`, `run_report.json`, `trace.jsonl` are not all present. Copy those files into `trials/<CASE>/unified/trial-N/attempt-N/generator/`. Re-run recorded `verifyRun` on the copy with adapter-receipt source SHA + recorded template SHA `7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2`. Only then write sibling `generator-binding.json` (five-tuple, `sources.plan`, `sources.input_lock`, snapshot of the five verifyRun inputs) and journal the two stages with `binding_digest` = SHA-256 of that file. No live-tree paths. No `qpo/` tree. Bind/close select on `config.modelPolicy.generator === 'dynamic-template-v5'`.
- `operator-close` takes `--campaign --case --lane --trial` only. No receipt. Next session refuses a new bind when that event exists.
- Do not grow `campaignCli.mjs`, `productionRuntime.mjs`, `armExecution.mjs`, or `exactAttemptReader.mjs` except a dispatch/wire line. Stage 3 modules: `replayBind.mjs`, `replayOperatorClose.mjs`, `replayPointerLock.mjs`.
- `evaluate` and `report` additive paths are not implemented. `evaluate --campaign dynamic-template-v5-replay` still fail-closes on `qpo_completed` / `qpo-binding.json`. `report` still throws on zero issued receipts. Those are Stage 4 and Stage 5.
- Do not mint `go-no-go.md` until the cohort verdict exists. Do not graduate the replacement-boundary ticket until scores land.

## Next command to run

```
git checkout -b wayfinder/qpo-v5-frozen-replay-s4
```

Then spawn an `implementer` for plan Stage 4 only (Reduced-generator evaluate seam). Stay on this worktree. Do not mint go-no-go.md. Do not start `report`.

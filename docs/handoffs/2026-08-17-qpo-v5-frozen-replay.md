# Handoff — QPO v5 frozen replay

## Goal

Lock a go/no-go on whether Dynamic-template-v5 can later become a Frozen-evidence substitute for the Current QPO pipeline, by replaying v5 against the already-frozen golden-backtest-v1 evidence for BCVE-6124, BCFR-4963, and BCED-5432 and scoring those plans with the same Plan-quality score judges. If go, leave a replacement-boundary spec. This effort runs the replay and score; it does not merge v5 into production.

Canonical map: [Dynamic-template-v5 frozen replay go/no-go](../../.scratch/qpo-v5-frozen-replay/map.md).
Approved plan: [Replay campaign stack (tickets 15–18)](../superpowers/plans/2026-08-17-qpo-v5-frozen-replay.md).

## Stage status

- Plan: `docs/superpowers/plans/2026-08-17-qpo-v5-frozen-replay.md`
- Just closed: **Stage 1 — Input adapter and `--feature`** (PR #727, squashed into `wayfinder/qpo-v5-frozen-replay` as `748e7ffc`)
- Next: **Stage 2 — Additive projector**
  - Milestone: "`projectCampaignEvents` accepts `generator_bound` / `generator_completed` (attempt-keyed) and Trial-scoped `operator_closed`, and still rejects those types' misuse and every previously rejected `qpo_*` sequence."
- Remaining after that: Stage 3 — `bind`, pointer lock, `operator-close`; Stage 4 — Reduced-generator evaluate seam; Stage 5 — Report additive. Then Case-gated early stop and ticket-19 `go-no-go.md`.
- Integration branch: `wayfinder/qpo-v5-frozen-replay` (worktree kept at `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`)

## Branch + PR

- Branch: `wayfinder/qpo-v5-frozen-replay` (worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`)
- PR: none to `m2021` / `main`. Stage 1 PR #727 is merged into the integration branch.
- Latest integration commit: `748e7ffc` (`feat(qpo): add v5 replay adapter and parameterized --feature (#727)`). Decision tickets 01–19 are resolved and committed. Stage 2 not started.

## Environment & ports

- Worktree root: `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-17-de0a706c`
- Primary checkout output (read and write durable runs here, never worktree `output/`): `/Users/xuyin/Documents/Repository/qa-skills/output/`
- Baseline campaign: `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/golden-backtest-v1/`
- Replay campaign output: `/Users/xuyin/Documents/Repository/qa-skills/output/plan-quality/dynamic-template-v5-replay/`
- Tracker: local markdown under `.scratch/qpo-v5-frozen-replay/`
- No services or ports required until a replay is actually run. Dashboard for existing runs is `http://127.0.0.1:4317/` if needed.
- Consult every session: `CONTEXT.md` (Plan-quality and reduced workflows), `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`, `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/README.md`, `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md`, `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md`.
- Parent stays orchestrator. Code slices go to an `implementer`. One stage per `/stage-done`.

## Done (with evidence)

- [x] Named the destination and charted the map — evidence: `.scratch/qpo-v5-frozen-replay/map.md`.
- [x] Resolved decision tickets 01–19 — evidence: each issue `Status: resolved`; sibling `campaign.json` and `bars.json` minted.
- [x] Approved implementation plan — evidence: plan `Status: Approved on 2026-08-17`.
- [x] Closed Stage 1 — Input adapter and `--feature` — evidence:
  - A1 this turn: `npx vitest run …/replayAdapter.test.mjs …/campaignConfig.test.mjs` → 13 passed, exit 0
  - A2 this turn: five v5 test files → 34 passed, exit 0; omitted `--feature` still writes BCIN-8194
  - A3 this turn: `wc -l …/replayAdapter.mjs` → 86 (≤ 200)
  - E1 confirmed: `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/s1-adapter-tree.md` (fresh dump at `/var/folders/q8/l671j9ws635cvgzy3svvtgmcx2crw6/T/qpo-v5-s1-stage-done-0EWMNT`; receipt sha256 `21c84d0ff3cf1c3aa9dfe5ccbcdea98791ab8e1f6f2100eb84e5e5de44d94752`)
  - Merged PR #727 into `wayfinder/qpo-v5-frozen-replay` as `748e7ffc`

## Remaining (ordered)

1. Stage 2 — Additive projector (`generator_bound` / `generator_completed` / Trial-scoped `operator_closed`).
2. Stage 3 — `bind`, pointer lock (`source_campaign`), `operator-close`.
3. Stage 4 — Reduced-generator evaluate seam.
4. Stage 5 — `report` additive per-case block.
5. Run Case-gated early stop: BCVE-6124 → BCFR-4963 → BCED-5432. Evaluate Trial *n* before generating Trial *n+1*.
6. When the cohort verdict exists, author `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md` per ticket 19.
7. On go / go-with-caveat only, graduate a sibling ticket for `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/replacement-boundary.md`.

Still fog (not tickets): replacement-boundary responsibilities after scores land. Do not invent that spec in `go-no-go.md`.

## Deviations

- Charting and the first grilling session began as uncommitted work on `main` in this worktree. Isolation onto `wayfinder/qpo-v5-frozen-replay` is done (`4c0b2047`).
- Research agents wrote on isolated worktrees. Findings live in `.scratch/qpo-v5-frozen-replay/research/`.
- Map Notes override Wayfinder’s plan-only default: replay and score are in this effort. Shipping the substitute is not.
- Stage 1 `armExecution.mjs` grew 203 → 210 lines from passing `snapshot.feature_id` into existing helpers. No new functions. Plan said do not grow that file; the extra seven lines are the required `--feature` wiring.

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
- Current `campaignProjection` rejects unknown event types and is attempt-keyed. Stage 2 must add `generator_bound` / `generator_completed` (first event may be `generator_bound`; no `attempt_started`) and Trial-scoped `operator_closed` on `state.trials[case/lane/trial]`. Do not reuse `qpo_bound`, `qpo_completed`, `attempt_terminal`, or `operatorDecision`.
- Pointer lock (Stage 3): first successful `bind` writes `inputs.lock.json` with `campaign_id: dynamic-template-v5-replay` and `source_campaign: "golden-backtest-v1"`. `assertRoot` today requires `campaigns/<this id>/frozen-inputs` — that is the Stage 3 change. Do not copy the corpus.
- `evaluate` and `report` additive paths are not implemented. `evaluate --campaign dynamic-template-v5-replay` still fail-closes on `qpo_completed` / `qpo-binding.json`. `report` still throws on zero issued receipts.
- Do not mint `go-no-go.md` until the cohort verdict exists. Do not graduate the replacement-boundary ticket until scores land.

## Next command to run

```
git checkout -b wayfinder/qpo-v5-frozen-replay-s2
```

Then spawn an `implementer` for plan Stage 2 only (additive projector). Stay on this worktree. Do not mint go-no-go.md. Do not start bind/evaluate/report.

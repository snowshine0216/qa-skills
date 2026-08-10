# Handoff — QPO frozen backtest Stage 5

## Goal

Run the single BCVE-6124 `cutoff_clean` canary on the approved frozen evidence,
then prove its exact contract without any live retrieval.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Just closed: **Stage 4 — Freeze all three cases** (PR [#693](https://github.com/xuyin_mstr/qa-skills/pull/693), squash-merged into `codex/golden-backtest-handoff` as `527d54b0a8399b8b577e2644eb4927eec85e3ca1`)
- Next: **Stage 5 — BCVE-6124 canary**
  - Milestone: "BCVE-6124 `cutoff_clean` trial 1 completes ordinary QPO with frozen evidence, valid receipts, exact checks, terminal Phase 7 knowledge work, and zero live retrieval."
- Remaining after that: Stages 6–9 from the same plan
- Integration branch: `codex/golden-backtest-handoff` (worktree kept at `/Users/xuyin/.codex/worktrees/b1af/qa-skills`)

## Branch + PR

- Branch: `codex/golden-backtest-handoff-s5`
- PR: none yet

## Environment & ports

- No service or port is required.
- Campaign output root: `/Users/xuyin/.codex/worktrees/b1af/qa-skills/output/plan-quality/golden-backtest-v1`
- Credentials remain in the main repository `.env`; do not print or copy them.

## Done (with evidence)

- [x] Stage 4 input lock was approved (`INPUT-LOCK-APPROVAL`) and PR #693 was squash-merged.
- [x] `verify --inputs-only` reported `INPUTS_VALID` with exit 0; no `trials/` directory existed before Stage 5.
- [x] Stage 4 diff hygiene and pre-push checks passed; the independent six-lane / 18-manifest audit found zero generator-visible Defect/Bug rows while preserving each root feature.

## Remaining (ordered)

- [ ] Start a fresh parent session with `fork_turns: none` and write the native parent receipt.
- [ ] Run `npm run eval:plan-quality -- run --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1`.
- [ ] Relay every QPO `SPAWN_MANIFEST` using cheaper Terra child coding/evidence roles, write the parent attestations for each child receipt, and re-run that identical command until `QPO_TRIAL_COMPLETE`.
- [ ] If interrupted, run `npm run eval:plan-quality -- resume --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1`; never use bare `resume`.
- [ ] Run `npm run eval:plan-quality -- evaluate --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1 --exact-only` and require exit 0 with `EXACT_VALID`.
- [ ] Run `npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --case BCVE-6124 --lane cutoff_clean --trial 1 --attempt 1` and require exit 0, fourteen terminal phase rows, and the terminal knowledge hook.
- [ ] Review the canary dossier: trial `qpo-run-ref.json`, `exact-checks.md`, receipts, trace, and knowledge diff; confirm matching manifest digest, zero live retrieval, no answer key, expected models, and a readable final plan.
- [ ] Record findings in the campaign README and this handoff; commit with `git add skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md docs/handoffs/2026-08-11-qpo-frozen-backtest-s5.md && git commit -m "test(qpo): record BCVE frozen canary"`.
- [ ] Stop at `CANARY-ACCEPTANCE`. Do not run semantic judges or any additional trials.

## Deviations

- none yet

## Awaiting human confirmation

- `CANARY-ACCEPTANCE` is required after the canary evidence and exact checks are recorded. Do not proceed to judges or further trials without approval.

## Gotchas & landmines

- Use a fresh parent session with `fork_turns: none`; the native parent receipt is required before Phase 0.
- Relay every QPO `SPAWN_MANIFEST` with cheaper Terra child coding/evidence roles and write parent attestations. Do not substitute an inferred parent-model record.
- Every `run`, `resume`, and `evaluate` command must name the case, lane, trial, and attempt explicitly; never run bare `resume`.
- Frozen evidence is the only allowed retrieval source. Do not perform live Jira, GitHub, Confluence, Figma, wiki, XF, capability, or research retrieval.
- Run exact-only evaluation and the scoped verify command. Do not run judges or additional trials in this stage.

## Next command to run

```sh
git switch -c codex/golden-backtest-handoff-s5 codex/golden-backtest-handoff
```

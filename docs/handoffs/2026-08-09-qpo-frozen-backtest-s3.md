# Handoff — QPO frozen backtest Stage 3

## Goal

Complete Stage 3 of
[`2026-08-08-qpo-frozen-evidence-backtest.md`](../superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md)
using the independently approved remediation design in
[`2026-08-09-qpo-stage3-review-remediation-design.md`](../superpowers/specs/2026-08-09-qpo-stage3-review-remediation-design.md):
fixture-backed `prepare/verify/run/resume/evaluate/report` commands must enforce
immutable and recoverable campaign state, approved inputs, validated child
relay, trusted exact derivation, semantic archive independence, and correct
report eligibility without retrieving live campaign inputs.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Current: **Stage 3 — Campaign CLI, isolation, exact gates, semantic archive, and documentation**
  - Status: **remediation design complete and independently approved; awaiting human review of the written spec before implementation planning**
  - Milestone: "Fixture-backed `prepare/verify/run/resume/evaluate/report` commands enforce immutable state, workspace isolation, model receipts, QPO run binding, exact-before-semantic evaluation, archive independence, and documented recovery without retrieving live campaign inputs."
- Next within Stage 3: write and approve a strict-TDD implementation plan for the reviewed remediation spec, then execute it.
- Next stage, only after Stage 3 passes a new independent whole-branch review and `stage-done`: **Stage 4 — Freeze all three cases**
  - Milestone: "All three cases have complete, reviewable frozen catalogs and a passing `inputs.lock.json`; no plan has been generated."
- Integration branch: `codex/golden-backtest-handoff` (kept worktree: `/Users/xuyin/.codex/worktrees/b1af/qa-skills`)
- Stage branch: `codex/golden-backtest-handoff-s3` (kept worktree: `/Users/xuyin/.codex/worktrees/qpo-s3/qa-skills`)

## Branch + PR

- Branch: `codex/golden-backtest-handoff-s3`
- Spec head before this handoff: `c373b4a9` (`docs(qpo): revalidate operator decisions on retry`)
- Design commit series: `6a16bc09`, `33c0193d`, `876405cc`, `7f9a3d7f`, `c373b4a9`
- PR: none yet
- Integration PR #674 was not targeted, changed, or merged.

## Environment & ports

- Repository worktree: `/Users/xuyin/.codex/worktrees/qpo-s3/qa-skills`
- Node verified this session: `v25.8.1`
- No service or port is required for fixture gates.
- Fixture commands require:
  `PLAN_QUALITY_FIXTURES_DIR=skills/qa-plan-orchestrator/benchmarks/plan-quality/test/fixtures/campaign`
- Do not configure or use live Jira, GitHub, Confluence, Figma, Tavily, Feishu, Teams, or other campaign credentials during Stage 3 remediation.

## Done (with evidence)

- [x] Resumed the correct isolated worktree and confirmed branch `codex/golden-backtest-handoff-s3` with a clean baseline at `3ad2bae8`.
- [x] Reproduced the authoritative scoped review context; C1-C3 and I3 remain not addressed in implementation, I1/I2/I4 are addressed, and N1-N3 remain load-bearing.
- [x] Focused campaign baseline passed: 15 files / 89 tests.
- [x] Full repository baseline passed on Node `v25.8.1`: 1,644 Vitest files / 19,348 tests, 12 isolation suites, 164 Bats checks, and 13 cleanup checks.
- [x] Human approved the proposed bounded remediation design.
- [x] Wrote and committed `docs/superpowers/specs/2026-08-09-qpo-stage3-review-remediation-design.md` through `c373b4a9`.
- [x] Ran the mandatory independent spec-review loop. Iterations 1-4 found and drove closure of lifecycle, torn-log, publication, lock, input-materialization, relay, exact-row, semantic-snapshot, operator-receipt, and metric-eligibility gaps; iteration 5 returned `✅ Approved` with no issues.
- [x] Verified `git diff --check` and a clean worktree after the spec commits.
- [x] No production code, fixture, live evidence, measured trial, Stage 4 artifact, PR, or integration branch was changed during the design session.

## Remaining (ordered)

- [ ] Obtain the human's explicit review/approval of the written spec:
  `docs/superpowers/specs/2026-08-09-qpo-stage3-review-remediation-design.md`.
- [ ] After that approval, invoke `superpowers:writing-plans` and write the detailed strict-TDD plan. Use `~/.agents/templates/plan-template.md`, include `Decisions likely to change`, exact files/interfaces/RED commands, Stage 3 A1-A6, the six-command fixture flow, production non-live tripwires, and the independent whole-branch review gate.
- [ ] Present the plan for approval and execution choice. The repository instructions prefer `superpowers:subagent-driven-development` for the approved multi-step implementation.
- [ ] Implement the plan in strict RED-GREEN-REFACTOR order, covering:
  - C1: validate and frame events before durable append; enforce the complete lifecycle; make binding, disposal, halt authorization, locks, leases, and recovery crash-safe and idempotent.
  - C2/N1: require the approved input receipt and attempt-local materialization at `run`/`resume`; route real production child manifests through canonical validation and the durable relay/uncertainty protocol.
  - C3: use one fixture/production trusted reader; reclassify locked Jira rows against `as_of`; derive GitHub search coverage independently; emit scenario-local Golden, defect, and generated coordinates.
  - I3: exclude ineligible rows and noncanonical attempts from metrics; require valid reconciliation and complete semantic archives for repetition; populate generated unsupported rows.
  - N2: use owner-token, liveness, foreign-owner fail-closed, and safe local reclaim rules for the projection lock and attempt lease.
  - N3: return immutable verified semantic byte snapshots to reuse, reconciliation, discovery, and reporting consumers.
- [ ] Rerun Stage 3 A1-A6, the same-attempt `prepare -> verify -> run -> resume -> evaluate -> report` fixture flow, and production non-live tripwires.
- [ ] Obtain a new independent whole-branch review. Do not invoke `stage-done` unless it is clean.
- [ ] If clean, close Stage 3 into `codex/golden-backtest-handoff`, refresh this handoff, and stop for a new Stage 4 decision.

## Deviations

- The earlier cohesive final-fix wave (`72e08bd3`, `17e3beae`) and its internal reviewer reported clean, but the required original reviewer found residual load-bearing failures. The scoped review beginning at line 147 of `.superpowers/sdd/stage3-execution-plan/final-review.md` remains authoritative for implementation.
- The new remediation design is intentionally broader and more explicit than the earlier finding bullets. Independent spec review required concrete contracts for `qpo_bound`, operator-authorized halt recovery, torn JSONL tails, orphan adoption, foreign-owner refusal, attempt-local manifest derivation, uncertain child dispatch, generated-row reconciliation, immutable semantic snapshots, and canonical attempt selection. These are design commitments only; no implementation has started.
- The previous `2026-08-08-qpo-frozen-backtest-s3.md` instruction to preserve a `CLEAN` verdict remains superseded and must not be used to merge.
- Stage 3 has not reached `stage-done`; no Stage 4 prompt was issued.

## Awaiting human confirmation

- **Written remediation spec:** design direction was approved, and the written spec passed independent review, but the human has not yet explicitly approved the committed document. Settle by reviewing `docs/superpowers/specs/2026-08-09-qpo-stage3-review-remediation-design.md` and replying with approval or requested changes.
- **E1 fixture report:** human approval was not obtained. The artifact remains `output/plan-quality/golden-backtest-v1-fixture/reports/preliminary.md`.
- **E2 responsive benchmark map:** human approval was not obtained. Evidence remains under `output/playwright/benchmark-map/plan-quality-{desktop,mobile}.png`.
- **Stage 4 prerequisite:** authorized canonical Figma URLs remain required before affected real captures can be frozen, but they must not be collected during Stage 3 remediation.

## Gotchas & landmines

- Do not start implementation planning until the human approves the written spec; the design skill's user-review gate is still active.
- The final independent spec verdict is `✅ Approved` after five iterations. Preserve the final spec at `c373b4a9`; do not revert to an earlier, less complete design commit.
- In the implementation plan, label the spawn-manifest side-effect boundary explicitly as **child relay/dispatch** so tests are not misread as requiring validation before the QPO subprocess emits the manifest.
- Do not merge into `main`, target or merge integration PR #674, or enter Stage 4 from this state.
- Do not collect live evidence, freeze real cases, run measured trials, or configure campaign credentials while repairing Stage 3.
- Automated baselines are green but do not address the authoritative review reproductions: durable event-log poisoning, acceptance of a fresh `qpo_completed`, incorrect `golden_recall: 0.5`, and repetition completeness for invalid reconciliation.
- Do not trust `.superpowers/sdd/stage3-execution-plan/final-fix-report.md`; its `CLEAN` statement predates and is superseded by the official scoped re-review.
- Preserve M4 as a historical TDD-evidence gap and M7 as the authenticated-Figma prerequisite unless a newly approved plan changes those rulings.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qpo-s3/qa-skills && git status --short && git branch --show-current && git log -6 --oneline && sed -n '1,460p' docs/superpowers/specs/2026-08-09-qpo-stage3-review-remediation-design.md && sed -n '147,260p' .superpowers/sdd/stage3-execution-plan/final-review.md
```

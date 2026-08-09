# Handoff — QPO frozen-evidence backtest

## Goal

Build a staged, resumable, frozen-evidence Golden backtest for QPO across BCVE-6124, BCFR-4963, and BCED-5432. Measured runs must preserve the ordinary QPO workflow, substitute only retrieval with locked evidence, keep answer keys outside generator workspaces, and stop at every named stage boundary.

The design and nine-stage implementation plan are approved:

- `docs/superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md`
- `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`

## Stage status

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Closed: **Stage 1 — Model policy and documentation skeleton** (PR [#686](https://github.com/xuyin_mstr/qa-skills/pull/686), squash `a3663335` on `codex/golden-backtest-handoff`)
- Active: **Stage 2 — Frozen evidence schema, QPO providers, and GitHub eligibility**
  - Milestone: "QPO accepts a validated frozen manifest, materializes only included artifacts, blocks live retrieval and frozen gaps, derives GitHub candidates from cutoff-valid non-defect Jira tickets, excludes defect-fix/mixed-key PRs, and remains unchanged without the option."
  - State: implementation and repository gates are complete, but the one final scoped re-review found one load-bearing Phase 0 eval-bypass gap. Stage 2 is **not closed or merged**.
- Remaining after Stage 2: Stage 3 — campaign CLI/isolation/evaluation; Stage 4 — freeze all three cases; Stages 5–8 — measured per-feature execution; Stage 9 — reconciliation and proposals.
- Integration branch: `codex/golden-backtest-handoff` at `/Users/xuyin/.codex/worktrees/b1af/qa-skills`
- Stage worktree: `/Users/xuyin/.codex/worktrees/qpo-s2/qa-skills`

## Branch + PR

- Stage branch: `codex/golden-backtest-handoff-s2`
- Stage 2 implementation head: `dd16bec57480cdffcb652163b2893603673ee2ea` (`fix(qpo): close frozen evidence integrity gaps`); the handoff-only commit follows it.
- Stage PR: none yet
- Integration PR: [#674](https://github.com/xuyin_mstr/qa-skills/pull/674) remains open against `main`
- Do not merge or target `main`; Stage 2 must eventually merge into `codex/golden-backtest-handoff` through `stage-done`.

## Environment & ports

- Use the repository `.nvmrc` and existing runtime helper; do not install Node with Homebrew.
- No application service or port is required for the remaining Stage 2 repair.
- Do not use Jira, GitHub, Confluence, Figma, browser automation, or network retrieval for this repair.
- Do not collect live evidence or run measured trials.

## Done (with evidence)

- [x] Created the requested isolated Stage 2 worktree and branch from `codex/golden-backtest-handoff`.
- [x] Implemented validated frozen manifests, safe materialization, immutable provenance, provider adapters, frozen-gap gates, and unchanged behavior without the option.
- [x] Implemented Jira-authoritative GitHub candidate eligibility, whole-PR exclusion for defect/mixed-key PRs, canonical metadata/diff proof, unknown-key rejection, and audit ledgers.
- [x] Added fixture-only E1 acceptance evidence that executes the literal 14 production phase IDs without live retrieval, process exits, Stage 3 dispatch, or measured trials — artifact: `docs/handoffs/2026-08-08-qpo-frozen-backtest-s2.md`.
- [x] Closed the first whole-stage review's four findings and its internal audit's three additional findings in `dd16bec5`: hybrid resume/provenance rewriting, `FQPO_RUN_DIR` rebinding, exhaustive Phase 4a restrictions, exact GitHub key proof, unknown metadata keys, missing runtime fail-closed behavior, and deep runtime projection integrity.
- [x] Verified the repair head: A1 `61/61`; A2 `626/626`; ratchets `53/53`; full Vitest at four workers `1,629` files / `19,257` tests passed with `12` skipped; isolation passed; Bats `164/164`; cleanup `13/13`; worktree and diff checks clean.
- [x] Ran exactly one scoped final re-review. It confirmed the seven listed findings are closed and found one new load-bearing eval-mode bypass described below.

## Remaining (ordered)

- [ ] Add RED Phase 0 tests for both final-review reproductions:
  1. frozen task/run provenance exists, runtime marker is missing, and `EVAL_FIXTURES_DIR` is set;
  2. a valid matching frozen runtime exists and `EVAL_FIXTURES_DIR` is set.
- [ ] Fix `skills/qa-plan-orchestrator/scripts/lib/phase0/runPhase0.mjs` so frozen runtime/provenance integrity is checked before the eval-fixture branch and frozen/eval coexistence fails explicitly. Preserve ordinary eval behavior when no frozen binding exists.
- [ ] Run focused Phase 0/frozen/provider/front-door tests, the exact Stage 2 A1–A5 gates, and a fresh full repository gate. If default Vitest parallelism hits the known unrelated 4-second `cp -Rpc` timeout, isolate the affected files and rerun the complete Vitest denominator with `--maxWorkers=4`; do not call Stage 2 green without a complete pass.
- [ ] Request one fresh independent scoped review of the eval-bypass repair and its interaction with the Stage 2 trust boundary. Do not reuse the prior reviewer or claim that the prior NOT READY verdict became READY without this review.
- [ ] If the new review is clean, update the SDD ledger and execute `stage-done`: open the Stage 2 PR against `codex/golden-backtest-handoff`, present E1 for the single required human eyeball confirmation, merge only after confirmation, keep the worktree, refresh this handoff, and stop before Stage 3.
- [ ] If the new review finds another load-bearing issue, stop with `AUTONOMY-STOP` and refresh this handoff; do not silently start an unbounded review/fix loop.

## Deviations

- The first final review required one cohesive repair wave. Its internal diff audit found three additional integrity gaps, which were corrected inside that same wave before the official scoped re-review.
- The official scoped re-review returned NOT READY because Phase 0's legacy eval-fixture bypass precedes frozen runtime validation. This repair was intentionally not attempted in the exhausted review wave; the next session is a new, explicitly bounded repair/re-review cycle.
- A default-parallel full Vitest run hit unrelated `qa-browser-test` fixture `cp -Rpc` timeouts. The affected tests passed in isolation and the complete suite passed with four workers. Do not weaken or lengthen unrelated production timeouts as part of Stage 2.

## Awaiting human confirmation

- No human investigation or evidence collection is needed for the repair.
- After all automated gates and the fresh independent review are clean, `stage-done` requires one human eyeball confirmation of `docs/handoffs/2026-08-08-qpo-frozen-backtest-s2.md` before the Stage 2 PR is merged.

## Gotchas & landmines

- Final-review blocker: `runPhase0.mjs` currently checks `EVAL_FIXTURES_DIR` before `readFrozenRuntime`. The reviewer reproduced `PHASE_0_COMPLETE` and eval-artifact copying both when frozen provenance survived but the runtime marker was missing and when a valid frozen runtime was present. Frozen mode must never consume eval fixtures as a second evidence source.
- Preserve ordinary eval-fixture behavior when no frozen provenance/runtime is present; the fix is a frozen-mode conflict/integrity guard, not removal of the legacy eval path.
- A missing frozen runtime marker must fail closed whenever task or run provenance says the run is frozen.
- Binding must not convert an existing ordinary run to frozen or repair drifted provenance, including through `FQPO_RUN_DIR` without `--resume`.
- The entire runtime projection is digest-bound, including `asOf`, families, and materialized paths. Do not weaken that validation.
- Exhaustive Phase 4a shard prompts must retain frozen supplemental-research restrictions.
- GitHub key proof must continue to derive exact keys from canonical captured metadata, reject unknown keys, and exclude the whole PR for any Defect/Bug association.
- The final fix report is `.superpowers/sdd/2026-08-08-qpo-frozen-evidence-backtest/final-fix-report.md`.
- Do not change the manifest interface to add Stage 3 lane/trial CLI binding; that work remains parked for Stage 3.
- Do not collect live campaign evidence, run measured QPO trials, or enter Stage 3.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qpo-s2/qa-skills && git status --short && git branch --show-current && git log -3 --oneline
```

## Paste-ready next-session task

```text
Continue Stage 2 only from docs/handoffs/2026-08-08-qpo-frozen-evidence-backtest.md in /Users/xuyin/.codex/worktrees/qpo-s2/qa-skills on codex/golden-backtest-handoff-s2.

Stage 2 implementation is at dd16bec5 followed only by the handoff update, but the single final scoped re-review returned NOT READY for one load-bearing Phase 0 trust-boundary gap: EVAL_FIXTURES_DIR is handled before frozen runtime/provenance validation. The reviewer reproduced eval evidence being copied and PHASE_0_COMPLETE both when frozen provenance exists but the runtime marker is missing and when a valid matching frozen runtime exists.

Treat this session as one new explicitly bounded TDD repair/re-review cycle. First read Stage 2's verification tables and the handoff. Add failing tests for both reproductions, then change only the necessary Phase 0/frozen boundary so frozen integrity is checked before the eval branch and frozen/eval coexistence fails explicitly. Preserve ordinary eval behavior when no frozen binding exists. Re-run focused gates, exact Stage 2 A1–A5, and the full repository suite; then obtain one fresh independent scoped review of the repair.

If the review is clean, close Stage 2 with stage-done into codex/golden-backtest-handoff: create the Stage 2 PR, present docs/handoffs/2026-08-08-qpo-frozen-backtest-s2.md for the one human eyeball confirmation, merge only after confirmation, keep the worktree, refresh the handoff, and stop before Stage 3. If another load-bearing issue remains, AUTONOMY-STOP and update the handoff instead of starting an unbounded loop.

Do not collect live evidence, use external retrieval, run measured trials, or perform any Stage 3 work.
```

# Handoff — QPO frozen-evidence backtest

## Goal

Build a staged, resumable, frozen-evidence Golden backtest for QPO across
BCVE-6124, BCFR-4963, and BCED-5432. Measured runs must preserve the ordinary
QPO workflow, substitute only retrieval with locked evidence, keep answer keys
outside generator workspaces, and stop at every named stage boundary.

The approved design and nine-stage plan are:

- `docs/superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md`
- `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`

## Stage status

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Closed: **Stage 1 — Model policy and documentation skeleton** (PR [#686](https://github.com/xuyin_mstr/qa-skills/pull/686), squash `a3663335` into `codex/golden-backtest-handoff`)
- Just closed: **Stage 2 — Frozen evidence schema, QPO providers, and GitHub eligibility** (PR [#687](https://github.com/xuyin_mstr/qa-skills/pull/687), squash `1a334e2b` into `codex/golden-backtest-handoff`)
- Next: **Stage 3 — Campaign CLI, isolation, exact gates, semantic archive, and documentation**
  - Milestone: "Fixture-backed `prepare/verify/run/resume/evaluate/report` commands enforce immutable state, workspace isolation, model receipts, QPO run binding, exact-before-semantic evaluation, archive independence, and documented recovery without retrieving live campaign inputs."
- Remaining after that: Stage 4 — freeze all three cases; Stages 5–8 — measured per-feature execution; Stage 9 — cross-case reconciliation and enhancement proposals.
- Integration branch: `codex/golden-backtest-handoff` (worktree kept at `/Users/xuyin/.codex/worktrees/b1af/qa-skills`)
- Retained Stage 2 worktree: `/Users/xuyin/.codex/worktrees/qpo-s2/qa-skills` (detached at merged commit `1a334e2b`; stage branch deleted locally and remotely)

## Branch + PR

- Integration branch: `codex/golden-backtest-handoff` at `1a334e2b` before this handoff commit.
- Integration PR: [#674](https://github.com/xuyin_mstr/qa-skills/pull/674) remains open against `main`; do not merge it during an individual stage.
- Stage 2 PR: [#687](https://github.com/xuyin_mstr/qa-skills/pull/687) — merged.
- Stage 3 branch/worktree: not created yet; create `codex/golden-backtest-handoff-s3` from the integration branch in a new isolated worktree.

## Environment & ports

- Use the repository `.nvmrc` and existing runtime helper; do not install Node with Homebrew.
- No application service or port is required to begin Stage 3.
- Stage 3 is fixture-backed harness implementation. Do not collect live campaign evidence or run measured trials.
- Jira, GitHub, Confluence, Figma, browser automation, and live retrieval remain out of scope until the plan explicitly reaches the later evidence-freeze stage.

## Done (with evidence)

- [x] Implemented validated frozen manifests, safe materialization, immutable provenance, provider adapters, frozen-gap gates, and unchanged behavior without the option.
- [x] Implemented Jira-authoritative GitHub candidate eligibility, whole-PR exclusion for defect/mixed-key PRs, canonical metadata/diff proof, unknown-key rejection, and audit ledgers.
- [x] Added fixture-only E1 acceptance evidence with the literal 14 production phase IDs, 12 hash-bound sources, deterministic GitHub inclusion/exclusion proof, trial-local knowledge diffs, and no live retrieval — `docs/handoffs/2026-08-08-qpo-frozen-backtest-s2.md`.
- [x] Repaired the final Phase 0 trust-boundary blocker with RED tests for missing frozen runtime plus `EVAL_FIXTURES_DIR` and valid frozen runtime plus `EVAL_FIXTURES_DIR`. Frozen integrity now resolves first, coexistence fails explicitly, and ordinary non-frozen eval behavior remains unchanged — commits `9e0dcb4b` and `caad1d06` in PR #687's stage history.
- [x] Focused repair verification: Phase 0/eval `20/20`; QPO ratchets `29/29`.
- [x] Stage 2 A1: frozen core/providers `61/61`.
- [x] Stage 2 A2: QPO phase regression `628/628`.
- [x] Stage 2 A3: CLI/front-door Bats `16/16`.
- [x] Stage 2 A4: complete repository gate passed — Vitest `1,629` files / `19,259` tests with `12` skipped; isolation `12` suites; Bats `164` tests with `2` skipped; cleanup `13/13`.
- [x] Stage 2 A5: `git diff --check` exited 0.
- [x] Fresh independent scoped review returned READY: both frozen/eval bypasses closed, ordinary eval preserved, and no Critical, Important, or Minor findings.
- [x] Human E1 confirmation received before merge.
- [x] PR #687 squash-merged into the integration branch as `1a334e2b`; integration worktree retained and Stage 2 branch deleted.

## Remaining (ordered)

- [ ] Execute **Stage 3 only** from the approved plan using TDD and an isolated `codex/golden-backtest-handoff-s3` worktree.
- [ ] Implement the fixture-backed campaign CLI, immutable event/projection state, leases/workspaces, answer-key firewall, input locking, model receipts, exact checks, semantic archives, reconciliation, reports, and documentation defined by Stage 3.
- [ ] Run Stage 3's exact automated and eyeball gates, obtain review, and stop at `STAGE-3-REVIEW` for `stage-done`.
- [ ] Do not begin Stage 4 evidence freezing, live evidence collection, or any measured trial during Stage 3.
- [ ] After Stage 3: complete Stages 4–9 in order, stopping at every named boundary.

## Deviations

- The first whole-stage review required one cohesive repair wave. Its internal audit identified additional frozen-integrity gaps, all closed before the official scoped re-review.
- The first scoped final re-review returned NOT READY because Phase 0 handled `EVAL_FIXTURES_DIR` before frozen runtime validation. A separately authorized bounded TDD repair/re-review cycle closed it before Stage 2 merge.
- The first post-repair full gate exposed only a 51-line `runPhase0` ratchet regression. A behavior-preserving helper extraction restored the 50-line limit; the complete repository gate then passed twice on the corrected head.
- `gh pr merge --squash --delete-branch` completed the GitHub merge but could not switch locally because the integration branch was already checked out in its dedicated worktree. Cleanup was completed explicitly: the integration worktree was fast-forwarded, the retained Stage 2 worktree was detached at the merge commit, and the stage branch was deleted locally and remotely.
- No release-version or changelog change was added during stage closure because those files were outside the approved Stage 2 plan and would have invalidated the verified stage artifact.

## Awaiting human confirmation

- none

## Gotchas & landmines

- `codex/golden-backtest-handoff` is the integration branch. Stage branches must target it, never `main`; integration PR #674 stays open until the complete workstream is ready.
- Stage 3 owns campaign lane/trial/attempt CLI binding. Do not push those coordinates back into the Stage 2 manifest interface.
- Frozen mode must never consume `EVAL_FIXTURES_DIR`; ordinary eval mode must keep working when no frozen marker or provenance exists.
- A missing or malformed frozen runtime marker must fail closed whenever task or run provenance says the run is frozen.
- The entire frozen runtime projection is digest-bound, including `asOf`, families, and materialized paths. Do not weaken validation.
- Exhaustive Phase 4a shard prompts must retain frozen supplemental-research restrictions.
- GitHub key proof derives exact keys from canonical captured metadata, rejects unknown keys, and excludes the whole PR for any Defect/Bug association.
- The fixture acceptance artifact is evidence only. Do not treat its cached/generated outputs as live campaign runs.
- Do not collect live campaign evidence or run measured trials in Stage 3.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/b1af/qa-skills && git status --short && git branch --show-current && git log -3 --oneline
```

## Paste-ready next-session task

```text
Continue Stage 3 only from docs/handoffs/2026-08-08-qpo-frozen-evidence-backtest.md on integration branch codex/golden-backtest-handoff in /Users/xuyin/.codex/worktrees/b1af/qa-skills.

Stage 2 is closed: PR #687 was squash-merged as 1a334e2b after all A1–A5 gates, E1 confirmation, and a clean independent review. Treat codex/golden-backtest-handoff as the integration branch; do not target or merge main.

Read the approved design and the complete Stage 3 block in docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md. Create a new isolated worktree and branch codex/golden-backtest-handoff-s3 from the integration branch, then execute Stage 3 only with strict TDD and the repository's staged-plan workflow.

Stage 3 milestone: Fixture-backed prepare/verify/run/resume/evaluate/report commands enforce immutable state, workspace isolation, model receipts, QPO run binding, exact-before-semantic evaluation, archive independence, and documented recovery without retrieving live campaign inputs.

Run every Stage 3 automated gate and capture its named eyeball evidence, obtain the required independent review, and stop at STAGE-3-REVIEW. If clean, close Stage 3 with stage-done into codex/golden-backtest-handoff, keep the integration worktree, refresh this handoff, and provide the Stage 4 prompt.

Do not collect live evidence, freeze real cases, run measured trials, enter Stage 4, or merge integration PR #674.
```

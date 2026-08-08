# Handoff — QPO frozen-evidence backtest

## Goal

Build a staged, resumable, frozen-evidence Golden backtest for QPO across BCVE-6124, BCFR-4963, and BCED-5432. Measured runs must follow the ordinary QPO workflow, substitute only retrieval with locked evidence, keep answer keys outside generator workspaces, and evaluate generated plans against human Golden plans and dedicated post-cutoff defect evidence.

The revised [QPO Frozen-Evidence Golden Backtest Design](../superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md) and detailed nine-stage [implementation plan](../superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md) are user-approved. Stage 1 is authorized for implementation in a fresh session; no later stage is authorized by this approval.

## Stage status

- Design: `docs/superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md`
- Stage 1 SDD plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest-stage-1.md`
- Completed design draft v1: commit `9b3b2437` (`docs: design frozen-evidence QPO backtest`)
- Review state: design and implementation plan approved on 2026-08-08
- Next: **Stage 1 — model policy and documentation skeleton** on `codex/golden-backtest-handoff-s1`
  - Start in a fresh session and invoke `superpowers:subagent-driven-development` before implementation.
  - Scope the SDD ledger and task brief to Stage 1 only; do not let continuous execution enter Stage 2.
  - Explicitly dispatch Stage 1 mechanical implementation on `gpt-5.6-terra` at low reasoning, task review on `gpt-5.6-terra` at medium reasoning, and the final whole-stage review on `gpt-5.6-sol` at high reasoning.
  - Use fresh implementer and reviewer subagents, the SDD review-package loop, and the plan-owned `.superpowers/sdd/` ledger; do not implement in the controller session.
- Remaining after that: close Stage 1 with `stage-done`, merge its PR into `codex/golden-backtest-handoff`, refresh this handoff, and wait for the next stage decision. No benchmark execution is authorized yet.
- Integration branch: `codex/golden-backtest-handoff` (worktree kept at `/Users/xuyin/.codex/worktrees/b1af/qa-skills`)

## Branch + PR

- Branch: `codex/golden-backtest-handoff`
- State: pushed to `origin/codex/golden-backtest-handoff` for PR #674
- Selected planning commits:
  - `c4cde5a8` — release metadata for the approved plan
  - `3379d581` — approved implementation plan and Stage 1 SDD handoff
  - `26ac8c9d` — Codex worktree snapshot containing the approved design revision
  - `c63a5f4b` — handoff for the design-revision session
  - `9b3b2437` — frozen-evidence QPO backtest design draft
  - `1314e66d` — prior Golden backtest execution handoff
- PR: [#674](https://github.com/xuyin_mstr/qa-skills/pull/674) — `v0.16.42.1 docs: approve frozen-evidence backtest plan`
- Historical correctness implementation: PR #670 is merged; do not continue on its old feature branch

## Environment & ports

- Repository root: `/Users/xuyin/.codex/worktrees/b1af/qa-skills`
- Node runtime: use the repository `.nvmrc` and existing runtime helper; do not install Node with Homebrew
- Jira credentials are required later to paginate and validate the three cutoff trees
- GitHub credentials are required later to freeze PR evidence for the retained Jira ticket set
- Confluence access is required later to freeze the supplied SE Design pages
- Figma authentication was available in the Codex in-app browser during capture
- No services or ports are required for the immediate design revision
- Knowledge dashboard, if needed later: `bash skills/strategy-knowledge/scripts/run.sh dashboard`, default `http://127.0.0.1:4319/#/golden`

## Done (with evidence)

- [x] Reduced the intended cohort to BCVE-6124, BCFR-4963, and BCED-5432; BCVE-6862 is excluded — evidence: design commit `9b3b2437`
- [x] Recorded Jira-only `as_of`, current SE/Figma shadow evidence, frozen wiki/XF/deep/supplemental knowledge, strict QPO workflow preservation, per-trial isolation, model routing, CLI/output contracts, and cross-session stop points — evidence: design commit `9b3b2437`
- [x] Independently reviewed the v1 design and corrected Phase 0/Phase 7 isolation, preparation ownership, parent-model attestation, and resume semantics before commit — evidence: committed design plus clean `git diff --check`
- [x] Historically captured and locally hash-verified eight Figma screenshots for BCVE-6124 and BCED-5432; the gitignored bytes are no longer present in this worktree, so Stage 4 must recapture and hash-bind them before input locking.
- [x] Confirmed the branch has no open PR — evidence: `gh pr view --json ...` returned `no pull requests found for branch "codex/golden-backtest-handoff"`
- [x] Added a Jira-derived GitHub catalog contract that searches each retained non-defect ticket, persists zero-match rows, captures complete included PR evidence, and records all dispositions.
- [x] Added a deterministic mixed-key rule: exclude the whole PR when any associated Jira key resolves to Defect/Bug; excluded content remains outside generator workspaces.
- [x] Removed sibling capture/replay from the campaign and relied on QPO's existing default-off path without adding sibling-specific schema, adapter, or CLI work.

## Remaining (ordered)

- [x] Received user approval for the revised design.
- [x] Wrote the detailed staged TDD implementation plan with exact files, commands, automated gates, eyeball evidence, coverage maps, and named stops.
- [x] Received explicit approval of the implementation plan and authorization for Stage 1 in a fresh SDD session.
- [ ] Implement and close Stage 1 only, using the explicit cheaper-model routing above.
- [ ] Obtain the next stage decision before implementing frozen retrieval/campaign behavior or preparing live evidence.
- [ ] Only after the later input-lock approval: run Jira pagination, GitHub PR freezing, or measured QPO trials.
- [ ] Recapture the six BCVE-6124 and two BCED-5432 Figma frames during Stage 4; do not rely on the unavailable earlier `output/` bytes.
- [ ] Do not start evidence preparation or any measured QPO trial in the design/plan session.

## Deviations

- The original shipped benchmark contract had four cases; the user removed BCVE-6862 because it has no useful reference material.
- The v1 frozen-evidence design included sibling-plan capture/replay. The user clarified that Phase 1 sibling plans are already disabled for this campaign, so those requirements must be removed rather than implemented.
- The v1 design mentioned frozen GitHub evidence generically but did not define the ticket-to-PR eligibility rule. The user clarified that PRs must be fetched for valid retained Jira tickets while defect-fix PRs must be excluded.
- The design and implementation plan were subsequently revised and approved; only Stage 1 is authorized for the next session.

## Awaiting human confirmation

- None for Stage 1. The approved conservative whole-PR mixed-key exclusion remains binding for Stage 2 and the later input-lock review.

## Gotchas & landmines

- The design and plan are approved, but this authorization covers Stage 1 only. Do not enter Stage 2 or collect live benchmark evidence without a new stage decision.
- `as_of` applies to Jira tickets only. GitHub PR eligibility is inherited from the cutoff-valid Jira allowlist; do not independently time-filter PRs by merge or creation date unless the revised design explicitly adds such a rule.
- Excluding post-cutoff Jira defects is not sufficient: PRs whose purpose is fixing Defect/Bug tickets must also be absent from generator-visible GitHub evidence.
- Keep an auditable exclusion ledger. An empty PR set without searched Jira keys, query sources, and exclusion reasons is not valid frozen evidence.
- Phase 1 sibling plans already default off. Do not add campaign work for them and do not opt in with `--with-sibling-plans`.
- Candidate Goldens and dedicated defect reports are evaluator-only answer sets. They must be physically absent from every measured generator workspace and parent/child generator session context.
- Current SE Design pages and Figma captures are retrospective `design_shadow` evidence only. Jira is the only evidence family governed by historical `as_of`.
- QPO Phase 0 catalog mutation and Phase 7 knowledge injection must still run normally inside each disposable trial-local knowledge clone; isolation, not a special bypass, prevents cross-trial contamination.
- The earlier raw Figma captures were gitignored and are no longer available in this worktree. Stage 4 must recapture them, then ingest/copy and hash-bind them before locking inputs.
- The full repository suite passed during PR shipping on 2026-08-08. No live QPO command has been run for this design-only workstream.

## Paste-ready next-session task

```text
Continue the approved QPO frozen-evidence backtest from docs/handoffs/2026-08-08-qpo-frozen-evidence-backtest.md. Execute only Task 1 from docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest-stage-1.md in a fresh branch/worktree named codex/golden-backtest-handoff-s1. Invoke superpowers:subagent-driven-development before implementation, run its sdd-workspace and task-brief scripts against that Stage 1 plan, and maintain its progress ledger. Explicitly use gpt-5.6-terra with low reasoning for mechanical implementation and gpt-5.6-terra with medium reasoning for task review; use gpt-5.6-sol with high reasoning only for the final whole-stage review. Follow TDD, the review/fix loop, and verification exactly. Then use stage-done to open/merge the Stage 1 PR into codex/golden-backtest-handoff, refresh this handoff, and stop before Stage 2. Do not prepare live evidence or run measured QPO trials.
```

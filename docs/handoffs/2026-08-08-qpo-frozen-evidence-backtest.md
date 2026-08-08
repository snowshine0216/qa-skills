# Handoff — QPO frozen-evidence backtest

## Goal

Build a staged, resumable, frozen-evidence Golden backtest for QPO across BCVE-6124, BCFR-4963, and BCED-5432. Measured runs must follow the ordinary QPO workflow, substitute only retrieval with locked evidence, keep answer keys outside generator workspaces, and evaluate generated plans against human Golden plans and dedicated post-cutoff defect evidence.

The revised [QPO Frozen-Evidence Golden Backtest Design](../superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md) and detailed nine-stage [implementation plan](../superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md) are user-approved. Stage 1 is closed. Stage 2 remains a separate user decision; no frozen-evidence implementation, live evidence preparation, or measured benchmark execution is authorized by the Stage 1 closure.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Design: `docs/superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md`
- Just closed: **Stage 1 — Model policy and documentation skeleton** (PR [#686](https://github.com/xuyin_mstr/qa-skills/pull/686), squashed into `codex/golden-backtest-handoff` as `a3663335`)
- Next: **Stage 2 — Frozen evidence schema, QPO providers, and GitHub eligibility**
  - Milestone: "QPO accepts a validated frozen manifest, materializes only included artifacts, blocks live retrieval and frozen gaps, derives GitHub candidates from cutoff-valid non-defect Jira tickets, excludes defect-fix/mixed-key PRs, and remains unchanged without the option."
  - Requires a new explicit user decision before implementation.
- Remaining after that: Stage 3 — campaign CLI/isolation/evaluation; Stage 4 — freeze all three cases; Stages 5–8 — measured per-feature execution; Stage 9 — cross-case reconciliation and enhancement proposals.
- Integration branch: `codex/golden-backtest-handoff` (worktree kept at `/Users/xuyin/.codex/worktrees/b1af/qa-skills`)

## Branch + PR

- Branch: `codex/golden-backtest-handoff`
- State: Stage 1 merged and pushed to `origin/codex/golden-backtest-handoff`; integration PR #674 remains open against `main`
- Selected planning commits:
  - `c4cde5a8` — release metadata for the approved plan
  - `3379d581` — approved implementation plan and Stage 1 SDD handoff
  - `26ac8c9d` — Codex worktree snapshot containing the approved design revision
  - `c63a5f4b` — handoff for the design-revision session
  - `9b3b2437` — frozen-evidence QPO backtest design draft
  - `1314e66d` — prior Golden backtest execution handoff
- PR: [#674](https://github.com/xuyin_mstr/qa-skills/pull/674) — `v0.16.42.1 docs: approve frozen-evidence backtest plan`
- Stage PR: [#686](https://github.com/xuyin_mstr/qa-skills/pull/686) — merged as `a3663335` (`v0.16.42.2 chore: align frozen backtest model policy`)
- Historical correctness implementation: PR #670 is merged; do not continue on its old feature branch

## Environment & ports

- Repository root: `/Users/xuyin/.codex/worktrees/b1af/qa-skills`
- Node runtime: use the repository `.nvmrc` and existing runtime helper; do not install Node with Homebrew
- Jira credentials are required later to paginate and validate the three cutoff trees
- GitHub credentials are required later to freeze PR evidence for the retained Jira ticket set
- Confluence access is required later to freeze the supplied SE Design pages
- Figma authentication was available in the Codex in-app browser during capture
- No services or ports are required until a later evidence-preparation or measured-execution stage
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
- [x] Stage 1 changed `qa-subcategory-drafter`, `qa-topcategory-drafter`, and `qa-refactor` to `sonnet`/Terra-medium while keeping `qa-reviewer` and `qa-quality-refactor` on `opus`/Sol-high; source mirrors and generated profiles agree — evidence: PR #686, focused gate `55/55`, generator `--check` exit 0.
- [x] Added a non-executable campaign README with exactly the six approved future commands, the three-case cohort, `cutoff_clean`/`design_shadow` lanes, stop boundary, and default-off sibling constraint — evidence: `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md` and confirmed E1 artifact `docs/handoffs/2026-08-08-qpo-frozen-backtest-s1.md`.
- [x] Completed the Stage 1 SDD task review and Sol-high whole-stage review with no remaining findings; a later ship review caught and fixed the stale `figma_shadow` wording before merge — evidence: commits `fa4d5a52`, `714550b5`, and squash `a3663335`.
- [x] Closed every Stage 1 automated gate on the final PR head — evidence: A1 `55/55`; A2 generated profiles current; A3 `git diff --check` exit 0; A4 `19,174` Vitest tests, `12` isolation suites, `153` Bats tests, and `13` cleanup assertions passed.
- [x] User confirmed Stage 1 eyeball evidence; PR #686 was squash-merged into the integration branch and the stage branch was removed locally and remotely. The Stage 1 worktree remains at `/Users/xuyin/.codex/worktrees/qpo-s1/qa-skills`, detached at `a3663335`.

## Remaining (ordered)

- [x] Received user approval for the revised design.
- [x] Wrote the detailed staged TDD implementation plan with exact files, commands, automated gates, eyeball evidence, coverage maps, and named stops.
- [x] Received explicit approval of the implementation plan and authorization for Stage 1 in a fresh SDD session.
- [x] Implemented and closed Stage 1 with the approved role routing, SDD review loop, release metadata, stage gate, and confirmed eyeball artifact.
- [ ] Obtain an explicit Stage 2 decision before implementing frozen retrieval behavior.
- [ ] If authorized, execute Stage 2 only on `codex/golden-backtest-handoff-s2` using its plan block, TDD, and a fresh staged handoff; do not enter Stage 3.
- [ ] Only after the later input-lock approval: run Jira pagination, GitHub PR freezing, or measured QPO trials.
- [ ] Recapture the six BCVE-6124 and two BCED-5432 Figma frames during Stage 4; do not rely on the unavailable earlier `output/` bytes.
- [ ] Do not start evidence preparation or any measured QPO trial before its named later-stage authorization.

## Deviations

- The original shipped benchmark contract had four cases; the user removed BCVE-6862 because it has no useful reference material.
- The v1 frozen-evidence design included sibling-plan capture/replay. The user clarified that Phase 1 sibling plans are already disabled for this campaign, so those requirements must be removed rather than implemented.
- The v1 design mentioned frozen GitHub evidence generically but did not define the ticket-to-PR eligibility rule. The user clarified that PRs must be fetched for valid retained Jira tickets while defect-fix PRs must be excluded.
- Stage 1's first implementation used `figma_shadow` in two new documentation lines. Pre-landing review verified that the approved cross-feature diagnostic lane is `design_shadow`; the original implementer corrected both lines in `714550b5` before merge.
- The `ship` workflow added `VERSION` and `CHANGELOG.md` release metadata (`0.16.42.2`) beyond the Stage 1 implementation commit's named file set, then committed them separately as required.

## Awaiting human confirmation

- none

## Gotchas & landmines

- The design and plan are approved, but this authorization covers Stage 1 only. Do not enter Stage 2 or collect live benchmark evidence without a new stage decision.
- `cases.json` and its tests still describe the historical four-case/`figma_shadow` contract. This drift is known and explicitly owned by Stage 3; the Stage 1 README is non-executable.
- `reports/preliminary.md` still points readers to operational details in the README that Stage 1 intentionally replaced with a skeleton. Treat the preliminary report as historical and reconcile its links during Stage 3 documentation completion.
- A broad ship-time `npm test` run once hit a transient `cp ... ETIMEDOUT` in `runStageKnowledgeSave.test.mjs`. The focused test passed `4/4` on both Stage 1 and integration checkouts; two subsequent full repository gates passed.
- `gh pr merge --delete-branch` completed the server-side squash but could not switch to the integration branch because that branch was already checked out in the kept integration worktree. The integration worktree was fast-forwarded directly; the Stage 1 worktree was detached at the merge commit before deleting only the stage branch.
- `as_of` applies to Jira tickets only. GitHub PR eligibility is inherited from the cutoff-valid Jira allowlist; do not independently time-filter PRs by merge or creation date unless the revised design explicitly adds such a rule.
- Excluding post-cutoff Jira defects is not sufficient: PRs whose purpose is fixing Defect/Bug tickets must also be absent from generator-visible GitHub evidence.
- Keep an auditable exclusion ledger. An empty PR set without searched Jira keys, query sources, and exclusion reasons is not valid frozen evidence.
- Phase 1 sibling plans already default off. Do not add campaign work for them and do not opt in with `--with-sibling-plans`.
- Candidate Goldens and dedicated defect reports are evaluator-only answer sets. They must be physically absent from every measured generator workspace and parent/child generator session context.
- Current SE Design pages and Figma captures are retrospective `design_shadow` evidence only. Jira is the only evidence family governed by historical `as_of`.
- QPO Phase 0 catalog mutation and Phase 7 knowledge injection must still run normally inside each disposable trial-local knowledge clone; isolation, not a special bypass, prevents cross-trial contamination.
- The earlier raw Figma captures were gitignored and are no longer available in this worktree. Stage 4 must recapture them, then ingest/copy and hash-bind them before locking inputs.
- The full repository suite passed during PR shipping on 2026-08-08. No live QPO command has been run for this design-only workstream.

## Next command to run

Run only after explicit Stage 2 authorization:

```bash
git worktree add /Users/xuyin/.codex/worktrees/qpo-s2/qa-skills -b codex/golden-backtest-handoff-s2 codex/golden-backtest-handoff
```

## Paste-ready next-session task

```text
Continue the approved QPO frozen-evidence backtest from docs/handoffs/2026-08-08-qpo-frozen-evidence-backtest.md. Stage 1 is closed in squash commit a3663335. First obtain explicit authorization for Stage 2. If authorized, execute only Stage 2 from docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md in a fresh branch/worktree named codex/golden-backtest-handoff-s2. Use TDD for every behavior change, preserve normal QPO behavior without the frozen option, keep sibling plans default-off, and implement the frozen manifest/provider plus Jira-derived GitHub eligibility contracts exactly. Run Stage 2's focused and repository gates, capture its fixture-only evidence artifact, close it with stage-done into codex/golden-backtest-handoff, refresh this handoff, and stop before Stage 3. Do not collect live campaign evidence or run measured QPO trials.
```

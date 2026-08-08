# Handoff — QPO frozen-evidence backtest

## Goal

Build a staged, resumable, frozen-evidence Golden backtest for QPO across BCVE-6124, BCFR-4963, and BCED-5432. Measured runs must follow the ordinary QPO workflow, substitute only retrieval with locked evidence, keep answer keys outside generator workspaces, and evaluate generated plans against human Golden plans and dedicated post-cutoff defect evidence.

The revised design draft is [QPO Frozen-Evidence Golden Backtest Design](../superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md). It now incorporates the cutoff-valid GitHub PR catalog and removes sibling-plan capture/replay work because QPO already defaults that source off. It is awaiting user review.

## Stage status

- Design: `docs/superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md`
- Completed design draft v1: commit `9b3b2437` (`docs: design frozen-evidence QPO backtest`)
- Review state: revised after v1; awaiting user approval; do not treat the revision as approved yet
- Next: **User review — cutoff-valid GitHub PR evidence and disabled sibling retrieval**
  - Milestone now present in the draft: "The frozen catalog searches every cutoff-valid non-defect Jira ticket, includes only eligible PR evidence, and excludes defect-fix and mixed-key PRs with an auditable ledger; no sibling-plan implementation is added."
- Remaining after that: incorporate user feedback, then write a detailed staged TDD implementation plan after explicit approval; no benchmark execution is authorized yet
- Integration branch: `codex/golden-backtest-handoff` (worktree kept at `/Users/xuyin/.codex/worktrees/b1af/qa-skills`)

## Branch + PR

- Branch: `codex/golden-backtest-handoff`
- State: two commits ahead of `origin/main` at handoff time
- Latest commits:
  - `9b3b2437` — frozen-evidence QPO backtest design draft
  - `1314e66d` — prior Golden backtest execution handoff
- PR: none for this branch (`gh pr view` returned no pull request)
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
- [x] Captured and locally hash-verified eight Figma screenshots for BCVE-6124 and BCED-5432 — evidence: `output/playwright/plan-quality/figma/capture-manifest.json`; six BCVE-6124 images and two BCED-5432 images matched their SHA-256 values
- [x] Confirmed the branch has no open PR — evidence: `gh pr view --json ...` returned `no pull requests found for branch "codex/golden-backtest-handoff"`
- [x] Added a Jira-derived GitHub catalog contract that searches each retained non-defect ticket, persists zero-match rows, captures complete included PR evidence, and records all dispositions.
- [x] Added a deterministic mixed-key rule: exclude the whole PR when any associated Jira key resolves to Defect/Bug; excluded content remains outside generator workspaces.
- [x] Removed sibling capture/replay from the campaign and relied on QPO's existing default-off path without adding sibling-specific schema, adapter, or CLI work.

## Remaining (ordered)

- [ ] Receive the user's review of the revised design and incorporate any requested changes. Do not invoke the detailed writing-plans workflow before explicit approval.
- [ ] After approval, write the detailed staged TDD implementation plan using the repository plan template, including exact files, commands, blocking automated verification, eyeball checks, coverage maps, and the named cross-session stops.
- [ ] Only after separate implementation and input-lock approvals: implement model changes, frozen retrieval/campaign CLI, Jira pagination, GitHub PR freezing, exact/semantic evaluation, and README/output documentation.
- [ ] Do not start evidence preparation or any measured QPO trial in the design/plan session.

## Deviations

- The original shipped benchmark contract had four cases; the user removed BCVE-6862 because it has no useful reference material.
- The v1 frozen-evidence design included sibling-plan capture/replay. The user clarified that Phase 1 sibling plans are already disabled for this campaign, so those requirements must be removed rather than implemented.
- The v1 design mentioned frozen GitHub evidence generically but did not define the ticket-to-PR eligibility rule. The user clarified that PRs must be fetched for valid retained Jira tickets while defect-fix PRs must be excluded.
- The user requested a handoff immediately after these latest notes, so the design was not edited in this final session. The handoff preserves them as pending work instead of claiming completion.

## Awaiting human confirmation

- Revised design review: the user still needs to approve the written design before the detailed implementation plan begins.

## Gotchas & landmines

- The revised design is uncommitted and awaiting review. Do not implement it or treat it as approved until the user confirms it.
- `as_of` applies to Jira tickets only. GitHub PR eligibility is inherited from the cutoff-valid Jira allowlist; do not independently time-filter PRs by merge or creation date unless the revised design explicitly adds such a rule.
- Excluding post-cutoff Jira defects is not sufficient: PRs whose purpose is fixing Defect/Bug tickets must also be absent from generator-visible GitHub evidence.
- Keep an auditable exclusion ledger. An empty PR set without searched Jira keys, query sources, and exclusion reasons is not valid frozen evidence.
- Phase 1 sibling plans already default off. Do not add campaign work for them and do not opt in with `--with-sibling-plans`.
- Candidate Goldens and dedicated defect reports are evaluator-only answer sets. They must be physically absent from every measured generator workspace and parent/child generator session context.
- Current SE Design pages and Figma captures are retrospective `design_shadow` evidence only. Jira is the only evidence family governed by historical `as_of`.
- QPO Phase 0 catalog mutation and Phase 7 knowledge injection must still run normally inside each disposable trial-local knowledge clone; isolation, not a special bypass, prevents cross-trial contamination.
- Raw Figma captures live under gitignored `output/` and will not survive worktree deletion. Ingest/copy and hash-bind them during the later input-freeze stage before deleting this worktree.
- No full test suite or live QPO command has been run for this design-only workstream.

## Next command to run

```bash
git diff -- docs/superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md docs/handoffs/2026-08-08-qpo-frozen-evidence-backtest.md
```

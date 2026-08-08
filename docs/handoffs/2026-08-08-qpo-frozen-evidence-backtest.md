# Handoff — QPO frozen-evidence backtest

## Goal

Build a staged, resumable, frozen-evidence Golden backtest for QPO across BCVE-6124, BCFR-4963, and BCED-5432. Measured runs must follow the ordinary QPO workflow, substitute only retrieval with locked evidence, keep answer keys outside generator workspaces, and evaluate generated plans against human Golden plans and dedicated post-cutoff defect evidence.

The current design draft is [QPO Frozen-Evidence Golden Backtest Design](../superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md). It requires one more revision before user approval because the latest user notes arrived after commit `9b3b2437`.

## Stage status

- Design: `docs/superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md`
- Completed design draft v1: commit `9b3b2437` (`docs: design frozen-evidence QPO backtest`)
- Review state: reopened; do not treat v1 as user-approved
- Next: **Design revision — cutoff-valid GitHub PR evidence and disabled sibling retrieval**
  - Milestone: "The frozen catalog includes PR evidence only for cutoff-valid Jira tickets, excludes defect-fix PRs with an auditable exclusion ledger, and records Phase 1 sibling-plan retrieval as disabled/not applicable."
- Remaining after that: independent spec re-review, user review, then a detailed staged TDD implementation plan; no benchmark execution is authorized yet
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
- [ ] Latest GitHub-PR and sibling-disable notes incorporated — not done; intentionally listed first under Remaining

## Remaining (ordered)

- [ ] Revise the design so frozen GitHub evidence is derived from the cutoff-valid Jira ticket allowlist. Include PRs associated with retained non-defect Jira tickets, exclude PRs whose purpose is Defect/Bug fixing, and persist included/excluded ticket-to-PR mappings, reasons, source URLs, capture time, and SHA-256 digests.
- [ ] Resolve and document the multi-key PR edge case: a PR that references both a retained non-defect ticket and a Defect/Bug key must have one deterministic include/exclude rule. Do not silently decide this while capturing evidence.
- [ ] Remove sibling-plan retrieval from this campaign. Update the Context, lane definitions, frozen retrieval table, preparation boundary, frozen-input output tree, Stage 2, Stage 4, verification text, decisions table, and any other `sibling` references. The frozen manifest should record `sibling_plans: not_applicable` with reason `campaign_disabled`, and measured QPO invocations must not pass `--with-sibling-plans`.
- [ ] Update the Phase 1 frozen-source contract to name Jira, GitHub PRs, Confluence/SE Design, and Figma explicitly while retaining QPO's ordinary Phase 1 completeness/post-validation path.
- [ ] Re-run the independent spec review against the two new requirements and correct any findings.
- [ ] Present the revised design file to the user for approval. Do not invoke the detailed writing-plans workflow before that approval.
- [ ] After approval, write the detailed staged TDD implementation plan using the repository plan template, including exact files, commands, blocking automated verification, eyeball checks, coverage maps, and the named cross-session stops.
- [ ] Only after separate implementation and input-lock approvals: implement model changes, frozen retrieval/campaign CLI, Jira pagination, GitHub PR freezing, exact/semantic evaluation, and README/output documentation.
- [ ] Do not start evidence preparation or any measured QPO trial in the design/plan session.

## Deviations

- The original shipped benchmark contract had four cases; the user removed BCVE-6862 because it has no useful reference material.
- The v1 frozen-evidence design included sibling-plan capture/replay. The user clarified that Phase 1 sibling plans are already disabled for this campaign, so those requirements must be removed rather than implemented.
- The v1 design mentioned frozen GitHub evidence generically but did not define the ticket-to-PR eligibility rule. The user clarified that PRs must be fetched for valid retained Jira tickets while defect-fix PRs must be excluded.
- The user requested a handoff immediately after these latest notes, so the design was not edited in this final session. The handoff preserves them as pending work instead of claiming completion.

## Awaiting human confirmation

- Multi-key PR policy: decide whether a PR referencing both a retained non-defect ticket and a Defect/Bug key is excluded entirely or included with the defect-linked changes quarantined. Recommended default for benchmark safety: exclude the whole PR and record every matched key/reason.
- Revised design review: after the PR/sibling changes are made and independently reviewed, the user still needs to approve the written design before the detailed implementation plan begins.

## Gotchas & landmines

- The current design file is committed but stale with respect to the latest notes. It still names sibling-plan retrieval in Context, lane inputs, the retrieval table, preparation restrictions, frozen-input directories, stage milestones, and decisions.
- `as_of` applies to Jira tickets only. GitHub PR eligibility is inherited from the cutoff-valid Jira allowlist; do not independently time-filter PRs by merge or creation date unless the revised design explicitly adds such a rule.
- Excluding post-cutoff Jira defects is not sufficient: PRs whose purpose is fixing Defect/Bug tickets must also be absent from generator-visible GitHub evidence.
- Keep an auditable exclusion ledger. An empty PR set without searched Jira keys, query sources, and exclusion reasons is not valid frozen evidence.
- Phase 1 sibling plans are campaign-disabled. Do not freeze an empty `_fetch.json` and call that equivalent; declare the family `not_applicable/campaign_disabled` and ensure the normal CLI flag stays off.
- Candidate Goldens and dedicated defect reports are evaluator-only answer sets. They must be physically absent from every measured generator workspace and parent/child generator session context.
- Current SE Design pages and Figma captures are retrospective `design_shadow` evidence only. Jira is the only evidence family governed by historical `as_of`.
- QPO Phase 0 catalog mutation and Phase 7 knowledge injection must still run normally inside each disposable trial-local knowledge clone; isolation, not a special bypass, prevents cross-trial contamination.
- Raw Figma captures live under gitignored `output/` and will not survive worktree deletion. Ingest/copy and hash-bind them during the later input-freeze stage before deleting this worktree.
- No full test suite or live QPO command has been run for this design-only workstream.

## Next command to run

```bash
rg -n "sibling|github|GitHub|Phase 1 source families|frozen-inputs|Knowledge inputs" docs/superpowers/specs/2026-08-08-qpo-frozen-evidence-backtest-design.md
```

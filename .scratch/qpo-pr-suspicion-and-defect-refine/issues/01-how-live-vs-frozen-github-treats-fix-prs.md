# How does live vs frozen GitHub treat defect-linked and late PRs?

Type: research
Status: resolved
Blocked by:

## Question

What does `qa-plan-orchestrator` actually do today with defect-linked PRs, mixed-key PRs, open PRs, and PRs that merge after the first successful plan?

Answer from primary sources, not operator memory:

- Live Phase 1: `qa-evidence-github`, `scripts/lib/promptDrafting/phase1GithubRequirements.mjs`, key inventory, post-validate.
- Frozen / catalog: `scripts/lib/evidence/githubPrEligibility.mjs`, `githubPrCatalog.mjs`, `frozenGithubCapture.mjs`.
- Refine GitHub retry: `scripts/lib/refine/evidenceRedispatchPolicy.mjs`, `redispatchStaleSourceEvidence.mjs`, `refineEvidenceManifest.mjs`.

Name, with file:line citations:

1. Which Jira keys are searched on the live path vs the frozen path.
2. Which dispositions are generator-visible (`included`) vs exclusion-ledger only.
3. Whether a PR linked only to a Defect/Bug (the BCIN-9488 / react-report-editor #1676 shape) can appear in `github_traceability_<KEY>.md` on a normal live run, a frozen-bound run, and a `--refine` after GitHub is already `available`.
4. Whether `github_raw_diff_<KEY>/` bytes participate in the Refine evidence hash.

Do not recommend a policy. Facts only.

## Answer

Live GitHub change impact searches the full Jira tree, including Defect/Bug keys, and will put a defect-only or mixed-key PR in `github_traceability_<KEY>.md` if the agent finds it. Frozen capture searches only Feature/Story/Task keys; the only generator-visible frozen disposition is merged `included` with no Defect/Bug among matches. A BCIN-9488 / #1676-shaped PR does not appear on a frozen-bound run. `--refine` after GitHub is already `available` does not re-search, so a PR that merges after the first successful plan cannot newly appear. `github_raw_diff_<KEY>/` bytes are skipped by the Refine evidence-hash walk.

Findings: [01-how-live-vs-frozen-github-treats-fix-prs.md](../research/01-how-live-vs-frozen-github-treats-fix-prs.md) on `research/qpo-github-eligibility-late-prs` (`a4ec17af`). Copied into this checkout; isolation worktree commit is not in this repo object store.

## Comments

- 2026-08-28: charting session dispatched research on throwaway branch `research/qpo-github-eligibility-late-prs`. Findings land at `.scratch/qpo-pr-suspicion-and-defect-refine/research/01-how-live-vs-frozen-github-treats-fix-prs.md`.
- 2026-08-28: research returned. Resolved. Isolation worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/subagent-01a0462a-93c4-7a03-8553-74aa7fc23202`.

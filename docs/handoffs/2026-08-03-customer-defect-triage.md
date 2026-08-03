# Handoff — customer defect triage

## Goal

Implement the gated [customer defect triage roadmap](../design/customer-defect-triage/README.md), beginning with source-faithful, sanitized Jira ingestion in [Stage 1](../design/customer-defect-triage/stage-1-data-fidelity.md). A future Stage 8 will reproduce unprocessed issues and investigate/follow up on new support comments.

## Stage status

- Plan: `docs/design/customer-defect-triage/stage-1-data-fidelity.md`
- Current: **Stage 1 — Customer Defect Data Fidelity** has completed its automated work and received E1 approval from xuyin. Candidate commit, commit-bound evidence, merge, and green gate creation are in progress.
- Next after Stage 1: **Stage 2 — Comment Consolidation and Triage Evidence**
  - Milestone: "Convert complete sanitized Jira descriptions and comment histories into provenance-bearing observations, explicitly reconcile human/automation contradictions, and derive explainable reproduction and information states."
- Remaining after that: Stages 3–7 core rollout; Stage 8 follow-up reproduction outline awaits detailed design.
- Integration branch: `codex/customer-defect-triage-design` in `/Users/xuyin/.codex/worktrees/9418/qa-skills`

## Branch + PR

- Branch: `codex/customer-defect-triage-design`
- PR: none yet

## Environment & ports

- Node.js: repository requires 22 or newer.
- Focused tests: `npx vitest run skills/customer-defect-triage/scripts/test/*.test.mjs`
- Jira live reconciliation later requires `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN` through `lib/env.mjs`.
- Stage 1 performs no model, Teams, server, or knowledge network actions.
- Planned server port in Stage 6: `4319`; no server exists yet.

## Done (with evidence)

- [x] Roadmap index and seven detailed stage plans created — evidence: `docs/design/customer-defect-triage/` structural verification passed.
- [x] Stage 8 outline added for support-comment follow-up, safe reproduction, Jira progress comments, and notifications — evidence: roadmap `## Stage 8` section.
- [x] Stage 1 plan reviewed against current shared Jira/output libraries and repository TDD constraints.
- [x] Gated `customer-defect-triage` skill scaffold implemented and exercised through `bin/qa-skills`; prerequisite checks reject stale commits as well as malformed or unapproved gates.
- [x] Complete Jira search/comment/changelog pagination and exact field discovery implemented — evidence: shared/source focused suite passed.
- [x] Open-scope, changed-since, and tracked-key acquisition implemented through TDD.
- [x] Source normalization, recursive redaction, and atomic persistence implemented — evidence: fixture ingest passed and persisted secret scan found zero findings.
- [x] Six-issue live Jira reconciliation produced — evidence: 6 issues, 0 missing, 0 extra, 0 metadata mismatches; 8 artifact files scanned with 0 credential findings.
- [x] Current focused Stage 1 suite passes — evidence: 7 files, 49 tests.

## Remaining (ordered)

- [x] Reviewer approved E1 after inspecting the six-issue reconciliation summary.
- [ ] Commit the Stage 1 candidate, rerun evidence against that commit, use the gate writer, and close Stage 1 through `stage-done`.
- [ ] Start Stage 2 only after `gate-result.json` validates green.

## Deviations

- The approved roadmap originally ended at Stage 7. Stage 8 is now recorded as an outline only; detailed design is intentionally deferred.
- Implementation is starting on the existing isolated design branch because the design package is uncommitted. Split or rename the branch before shipping if required.
- The live field catalog uses unqualified names (`Affected Customers`, `Latest Status`, `Release`), while JQL requires type-qualified references. The source configuration intentionally stores both names.
- The system skill validator rejects repository-required `version` and `command` frontmatter. The repository dispatcher and tests are used as the authoritative validation path.

## Awaiting human confirmation

- No human decision is outstanding. Stage 2 remains blocked only until the candidate is merged and the commit-bound green gate validates.

## Gotchas & landmines

- Existing callers still retain `searchIssues` on `/rest/api/3/issue/search`; the new customer-defect adapter exclusively uses the current `/rest/api/3/search/jql` token-paginated path.
- Closure detection requires changed-since results including Done issues plus direct refresh of tracked open keys; an open-only query is insufficient.
- Jira descriptions can contain credential-like text. Unsanitized bodies must never be written to fixtures, logs, artifacts, model prompts, or Teams.
- The external qanalyst checkout has unrelated user modifications; do not edit or revert them.
- Do not start Stage 2 without a committed Stage 1 candidate, fresh automated evidence, human E1 approval, and a green gate record.
- The fresh repository-wide closeout run is green: 1,412 Vitest files / 17,017 tests, isolation gate, 133 Bats checks, and 13 cleanup checks all passed.

## Next command to run

Review `/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1/reconciliation.md`; if it matches Jira, record E1 approval before any Stage 2 work.

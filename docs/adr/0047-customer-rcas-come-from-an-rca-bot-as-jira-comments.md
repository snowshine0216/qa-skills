# Customer RCAs come from a new RCA bot with two owner reviews, are posted as Jira comments only, and are collected into strategy-knowledge

Status: Proposed (T13, 2026-10-20 UTC+8). Spec: T13 spec (qa-progress measures confirmed PRs, AI closes and RCAs).
Supersedes: rca-orchestrator (retired).

The pipeline runs: Jira Bot runs the candidate query → the owner picks candidates → a new RCA bot drafts → the owner approves → Jira Bot posts the RCA as a **comment**. The description is never modified (D12, D13). Approved RCAs then become a new `rca` collect source in strategy-knowledge, which still goes through compile and human `promote` (D15). The candidate query covers customer defects (Affected Customers set) in BCFR/BCED/BCDA/BCVE/BCIN that are Done, excluding the resolutions `Will Not Fix`, `Duplicate` and `Not Reproducible` (D14; names verified read-only on 10-20).

**Considered options:** revive rca-orchestrator (rejected: it has no review gate, it overwrites the description, it reads candidates from an owner REST API, and it last ran 2026-03-29); let qa-progress `draft-rca` write the RCAs (rejected: it is draft-only by design).
**Consequences:** rca-orchestrator is deprecated and its publish phase removed. qa-progress counts the pipeline stages but never writes to Jira.

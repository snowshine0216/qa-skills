# Customer Defect Triage Progress

Updated: 2026-08-09

## Current position

- Integration branch: `codex/customer-defect-triage`
- Current mode: roadmap documentation is revised, independently approved, and fully verified; revised implementation has **not** started.
- Task 1 roadmap commits: `f2eff748` (revision), `b96f2686` (review fixes), and `92652770` (full Stage 2 gate dependency).
- Task 1's independent review initially found six Important issues. Fix round 1 resolved those six but exposed a Stage 2 E2 gate-chain bypass. Fix round 2 corrected that bypass; the Task 1 final scoped re-review verdict was **APPROVED**, with no new Critical/Important breakage.
- Controller-owned whole-revision closeout passed: the fresh final review is **Approved**, targeted documentation checks passed, and a fresh full `npm test` passed all four repository gates.

## Roadmap status

| Stage | Status | Evidence / next blocking condition |
|---|---|---|
| Design package | Revised, independently approved, and fully verified | Canonical spec remains authoritative; closeout review is Approved and the fresh full repository gate passed. |
| 1 — Data fidelity v1 | Historical green | PR #613 / exact integration evidence remain historical only and cannot enter revised Stage 2. |
| 1 — Data fidelity revised | Pending | Implement and close fresh A1–A5 and E1–E2 evidence on the promoted exact `HEAD`. |
| 2 — Comment consolidation | Pending, blocked by revised Stage 1 | Changed only for the proven #681 outer-orchestrated spawn/result/resume dependency; its full A1–A4 and E1–E2 gate is required before Stage 3. |
| 3 — Lifecycle partitions | Pending, blocked by Stage 2 | Requires the full Stage 2 green gate, including E2, on the promoted commit. |
| 4 — Owner shadow evaluation | Pending, blocked by Stage 3 | Roster approval must precede the final roster-dependent `processedBy` reduction. |
| 5 — Closed knowledge sync | Unchanged | Byte-for-byte unchanged by the roadmap revision; still blocked by Stage 4. |
| 6 — Teams and review server | Pending, blocked by Stage 5 | Operator-directory approval remains fail closed. |
| 7 — Scheduling and cutover | Pending, blocked by Stage 6 | Requires the named rollout approvals plus complete/redacted evidence before publication or delivery. |
| 8 — Follow-up reproduction | Outline only | Deferred pending later user discussion. |

## Scheduled fail-closed rollout inputs

- **Support-actor allowlist:** schedule the reviewed, non-empty, active, hash-bound account-ID approval at revised Stage 1 **A5/E2**. The unscheduled branch remains closed until then.
- **Eligible assignee roster:** schedule the reviewed, versioned, hash-bound eligible subset of the 12 researched candidates at Stage 4 **A1/E1**, before final `processedBy` reduction or assignment eligibility.
- **Recorded-operator directory:** schedule the reviewed, versioned, hash-bound directory at Stage 6 **A3/E2**. It remains distinct from the assignee roster and is required for new mutation commands.
- **Case Status semantic decision:** retain `customfield_10128` as `caseStatusCandidate` unless the reviewed Stage 1 A5/E2 disposition explicitly approves a stronger label; an explicit defer remains fail closed.

## Historical context and decisions

- Stage 1 v1 completed the former six-project ingestion/reconciliation baseline and was green on integration commit `af18544f411d77ad61a18bac9718065cbcda1e3b`. It is preserved as evidence, not as a revised-stage prerequisite.
- The approved revised scope is `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN`; `BCEN` and `BHDE` are excluded. The revised predicate, table-first page, Jira assignment/comment reconciliation, unauthenticated Recorded operator semantics, outer-orchestrated model boundary, 24×7 notifications, and observability contract are documentation contracts only.
- Stage 2 changed only because #681 proved a model-execution boundary dependency. Stage 5 stayed byte-for-byte unchanged. No runtime, configuration, package metadata, production code, or implementation test was changed or started by this roadmap revision.
- Preserve the dangling historical Stage 1/2 chain `513405ba` → `ac43c1db` → `da6e218a` → `3b799893` → `9522c489`; reconcile it before producing the implementation plan.

## Focused documentation verification

- Task 1 reports record clean diffs, exact allowed-path scope, Stage 5 unchanged, runnable gate coverage, Stage 2 baseline/boundary preservation, fail-closed approvals, Stage 4 ordering, and Stage 7 completeness-before-publication checks.
- Fix round 2 additionally records the exact full Stage 2 A1–A4/E1–E2 requirement in Stage 3 and a clean single-file correction.
- These focused checks support the scoped review verdict only. They do not substitute for the controller-owned final branch review or final `npm test`.
- Controller closeout separately verified exact documentation scope, diff cleanliness, active gate counts/coverage, #676–#685, local links, stale/placeholder scans, sealed Stage 5 predecessor semantics, and Stage 5 byte identity. The fresh full gate passed 1,627 Vitest files / 19,229 tests, 12 isolation suites, 153 Bats tests, and 13 cleanup checks.

## Next session

Reconcile the dangling Stage 1/2 chain non-destructively first. Then invoke `superpowers:writing-plans` in a separate session to create a **test-first implementation plan only** from the canonical specification and approved roadmap. Get plan approval and stop without implementation, production gate execution, push, PR, or merge.

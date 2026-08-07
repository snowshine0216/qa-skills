# Preliminary Plan Quality Backtest Report

- Review status: **preliminary**
- Generated: 2026-08-07
- Cohort: 4 features
- Scoreable cases: 0
- Reason: no cutoff-clean generated plan has completed the exact-check gate. Later Figma capture is an optional shadow input and does not block the primary lane.

## Input Readiness

| Case | First internal issue | `as_of` | Golden source | Dedicated defects report | Generated plan | Later Figma shadow | Preliminary state |
|---|---|---|---|---|---|---|---|
| BCVE-6124 | BCVE-9060 at 2026-06-26T03:46:01.690Z | 2026-06-26T03:46:01.689Z | Candidate, pinned | Complete and scope-pinned | Not run | Optional, not captured | Invalid: cutoff tree unresolved |
| BCFR-4963 | BCFR-5621 at 2026-07-14T08:00:51.487Z | 2026-07-14T08:00:51.486Z | Candidate, pinned | Complete and scope-pinned | Not run | Optional, not captured | Invalid: cutoff tree unresolved |
| BCVE-6862 | BCVE-9063 at 2026-06-26T05:32:00.601Z | 2026-06-26T05:32:00.600Z | Candidate, pinned | Complete and scope-pinned | Not run | Optional, not captured | Not evaluated: generation missing |
| BCED-5432 | BCED-6318 at 2026-07-10T02:23:11.443Z | 2026-07-10T02:23:11.442Z | Candidate, pinned | Complete and scope-pinned | Not run | Optional, not captured | Invalid: cutoff tree unresolved |

## Cutoff Probe Findings

- BCVE-6862 passed: BCVE-9063 and every later issue were excluded.
- BCVE-6124 failed closed because Jira comment streams for BCVE-9615 and BCVE-9147 were truncated.
- BCFR-4963 failed closed because the BCFR-5403 comment stream was truncated.
- BCED-5432 failed closed because the BCED-6194 comment stream was truncated.

No generator trial should start for the three unresolved trees. Fix or fully paginate the Jira comment retrieval, then rerun the same probes and update their pinned status.

## Source-Correctness Finding

The previous Golden corpus admitted every converted XMind in a page's attachment history. BCDA-10101 and BCED-5432 each displayed ten roots even though the pinned page body linked only `qa_plan_final.xmind`. The corrected source binding admits only page-linked attachments and records exclusions. BCDA-10101 is now 1 XMind attachment / 176 terminal nodes; BCED-5432 is 1 / 171.

This report does not interpret terminal nodes as QA scenarios. They are non-empty terminal XMindMark nodes projected into Golden coverage obligations.

## Comparison Ledger

No comparison ledger is emitted yet because a missing generated plan is an invalid input, not a semantic miss. After the generator trials exist, each Golden obligation and defect key will receive:

| Evidence | Required result |
|---|---|
| Exact check | Match/miss plus plan and answer-set coordinates |
| LLM run 1 | Covered/partial/missing plus quotations |
| LLM run 2 | Covered/partial/missing plus quotations |
| Reconciliation | `covered_exact`, `covered_semantic`, `missing`, or `needs_human_review` |
| Human disposition | Empty until reviewed |

## Human Review Questions

1. Confirm that “internal issue” means associated Jira issues of type Defect or Bug for all four features.
2. Confirm that the one-millisecond subtraction policy is the desired exact interpretation of “before the first internal issue.”
3. Identify any manual Figma capture source run selected for the optional shadow lane. Capture timestamps and digests remain later than the generation cutoff where applicable.
4. Decide whether the Figma-shadow delta should be reported per scenario, per coverage obligation, or both. The primary historical score remains cutoff-clean.
5. Approve the corrected Golden attachment binding before any candidate Golden is promoted.

## Next Executable Gate

For each case, run `backtestCutoffProbe.mjs` with the pinned `as_of`. Generate three cutoff-clean QPO trials only for a valid cutoff tree, then execute the exact and two independently archived semantic judge lanes described in the benchmark README. Add a hash-bound Figma-shadow trial later when manual frame evidence is available. Until then, every case remains preliminary and unscored.

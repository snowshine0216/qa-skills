---
id: workflow/group-related-tcs
category: workflow
layer: workflow
error_signatures:
  - "manual review"
  - "structural"
spec_globs: []
severity: spec-fixable
confidence: 0.6
hits: 0
linked_cases: []
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
Two or more TCs in the batch hit the same root cause (e.g. both stuck on the same Format-Panel undo issue, both blocked by the same data-flip pattern). Treating them as independent fixes wastes iteration budget and produces inconsistent partial fixes.

Source from S15 of the 2026-05-07 fix-batch session.

# Strategy
When the planner recognizes a pattern that already failed for another TC in this batch (case file with `status: FAIL` exists for the same `matched_pattern` ID this session), short-circuit the new TC straight to `manual_review_needed` with reference to the prior case. File ONE follow-up ticket grouping all affected TCs.

# Known limitations
Requires the orchestrator to read recent case files for the same `matched_pattern` ID — this is a future enhancement, currently a manual reviewer step.

# Example fix
TC97485_17 + TC97485_22 — both failed on the same wrapper/Format-Panel click-resolution issue.

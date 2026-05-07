---
id: non-determinism/value-swap-flip
category: non-determinism
layer: planner-heuristic
error_signatures:
  - "getGridCellTextByPos"
  - "Expected '$"
  - "received '$"
spec_globs:
  - "**/reportEditor/**"
verify_signal: NONDETERMINISTIC_VALUE_FLIP
severity: spec-fixable
confidence: 0.9
hits: 0
linked_cases: []
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
Position-based grid assertion fails because the actual value is itself a valid date or number, and the actual<→expected swap flips between CI and local runs (or run-to-run on the same machine after cache warm-up). Source from S2/S3 of the 2026-05-07 fix-batch session.

# Strategy
Insert an explicit ascending sort on a low-cardinality attribute (e.g. `sortAscendingRowsDropZoneForAttribute('Customer Birth Date')`) before the first assertion. Then derive expected values from the now-stable row 1.

# Known limitations
Does not help when the test exercises sort itself — see `dataset-flip-multi-cell.md` for the multi-cell version.

# Example fix
TC86187, commit `e06b39e` on `fix/batch-20260507`.

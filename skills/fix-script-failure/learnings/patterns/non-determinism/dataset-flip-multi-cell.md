---
id: non-determinism/dataset-flip-multi-cell
category: non-determinism
layer: planner-heuristic
error_signatures:
  - "instead we have"
  - "Expected"
  - "Received"
spec_globs:
  - "**/reportEditor/**"
verify_signal: NONDETERMINISTIC_DATASET_FLIP
severity: structural
confidence: 0.85
hits: 0
linked_cases: []
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
Multiple position-based assertions fail in a single block, where the `actual` of assertion N matches the `expected` of assertion N±1 (i.e. coupled rows have swapped). The test exercises sort behavior across multiple sort operations, so a single ascending sort cannot stabilize all of them. Source from S10 + recognition half of S11 of the 2026-05-07 fix-batch session.

# Strategy
**Do not patch in this fix-batch session.** Mark `manual_review_needed`. Real fix is one of:
1. Refactor all position-based assertions to lookup-by-stable-key (Region name, Manager name).
2. Pin the backend dataset (cold-cache or seed) — pending dataset_pin harness work.

# Known limitations
This is the explicit signal to short-circuit the iteration loop. Do not loop on iteration > 0.

# Example fix
TC85322 — failed (manual review). Iter-1 reverted to original spec; net branch change zero.

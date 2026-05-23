---
id: unsorted/spectre-screenshot-regression
category: unsorted
layer: planner-heuristic
error_signatures:
  - spectre-screenshot-regression
spec_globs: []
severity: spec-fixable
confidence: 0.5
hits: 1
linked_cases: []
created_at: 2026-05-23
updated_at: 2026-05-23
---
# Symptom
_Auto-drafted from a successful fix on TC85267_2._

# Strategy
_Operator: please polish._

# Example fix
Commit ``. Diff: No script change needed — WDIO spec passes; CI failure was Spectre visual comparison showing layout regression (truncated values, overlapping rows) when adding Trend to Columns. Possible product bug in column width handling. — WDIO spec passes locally. Spectre comparison in CI showed visual regression. Not a script issue.

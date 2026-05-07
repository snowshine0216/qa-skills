---
id: data-format/set-equality-vs-order
category: data-format
layer: planner-heuristic
error_signatures:
  - "but actual was"
  - "but received"
spec_globs: []
severity: spec-fixable
confidence: 0.7
hits: 0
linked_cases: []
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
After replacing DnD calls with context-menu equivalents, an array-equality assertion fails with the SAME elements but in different ORDER. Context-menu `Move` typically PREPENDS while DnD APPENDED. Source from S8 of the 2026-05-07 fix-batch session.

# Strategy
Where the test's intent is "this set of items is present in this collection," prefer set-equality over array-equality. If the original intent really was order-sensitive, the test author should explicitly sort the assertion input. Concretely: replace `expect(actual).toEqual(['a','b','c'])` with `expect([...actual].sort()).toEqual(['a','b','c'].sort())`, or update the expected order to match context-menu semantics.

# Known limitations
Some tests legitimately verify order — read the test's purpose before applying.

# Example fix
TC85824_2 — commit `8663cee` on `fix/batch-20260507`.

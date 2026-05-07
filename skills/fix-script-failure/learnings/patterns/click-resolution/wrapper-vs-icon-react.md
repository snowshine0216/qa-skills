---
id: click-resolution/wrapper-vs-icon-react
category: click-resolution
layer: planner-heuristic
error_signatures:
  - "still not clickable after"
  - "waitForElementClickable"
  - "single-icon"
spec_globs: []
severity: spec-fixable
confidence: 0.75
hits: 0
linked_cases: []
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
Page-object's click target points at an icon-span (`.mstr-ws-icons.single-icon-undo-normal`) but the React `onClick` handler is bound to the parent `.btn-wrapper`. WebDriver clicks the icon, no state change, test times out — even though `waitForElementClickable` returns OK.

Source from S12 of the 2026-05-07 fix-batch session.

# Strategy
Update the page-object selector to target the wrapper:
`.btn-wrapper:has(.single-icon-undo-normal)`. Keep the icon selector for the disabled-class check (the `disabled` class lives on the icon, not the wrapper).

# Known limitations
A wrapper-only refactor likely improves OTHER undo/redo specs in the repo. Run a wider regression before merging the broader change. See also `format-panel-context.md` for the Format Panel variant.

# Example fix
TC97485_22 iter-1 — commit `22fb927` on `fix/batch-20260507`.

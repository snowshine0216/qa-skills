---
id: click-resolution/format-panel-context
category: click-resolution
layer: planner-heuristic
error_signatures:
  - "still not clickable after"
  - "format panel"
  - "switchToFormatPanel"
spec_globs:
  - "**/reportUndoRedo/**"
severity: structural
confidence: 0.6
hits: 0
linked_cases: []
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
After `switchToFormatPanel()` + `expandTemplateSection()`, the toolbar's undo/redo button resolves to a "visible but not clickable" element. Either the Format Panel overlay obscures the toolbar, or the toolbar's undo target binds to a different DOM in this mode. The wrapper-fix from `wrapper-vs-icon-react.md` does not help here.

Source from S14 of the 2026-05-07 fix-batch session.

# Strategy
**Do not patch in this fix-batch session.** Mark `manual_review_needed`. The right shape is a page-object refactor with a context-aware fallback chain `(icon → wrapper → tooltip-trigger)` plus regression coverage across all undo/redo specs.

# Known limitations
Group with TC97485_22 and other Format-Panel undo TCs as one ticket — see `group-related-tcs.md`.

# Example fix
TC97485_17 — failed (manual review). Branch unchanged.

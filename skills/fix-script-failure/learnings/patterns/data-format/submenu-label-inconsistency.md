---
id: data-format/submenu-label-inconsistency
category: data-format
layer: planner-heuristic
error_signatures:
  - "clickContextMenuOption"
  - "context menu"
  - "not displayed after"
spec_globs: []
severity: spec-fixable
confidence: 0.65
hits: 0
linked_cases: []
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
Context-menu `Move` submenu uses **different label sets** depending on the source surface:
- Grid header context menu: `'Rows'`, `'Columns'`, `'Page-by'`.
- PageBy selector context menu: `'To Rows'`, `'To Columns'`, `'To Page-by'`.

Source from S9 of the 2026-05-07 fix-batch session.

# Strategy
When proposing a context-menu Move call, match the label set to the source surface. If unsure, browser-verify the menu's actual labels before committing.

# Known limitations
None known. This is a label catalogue, not a heuristic.

# Example fix
TC85824_2 — commit `8663cee` (used 'To Rows' for the PageBy selector path).

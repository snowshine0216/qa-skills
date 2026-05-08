---
id: dnd/move-target-out-of-bounds
category: dnd
layer: verify-signal
error_signatures:
  - "move target out of bounds"
  - "WebDriver actions"
  - "Request failed with status 500"
spec_globs: []
verify_signal: INFRA_DND_BROKEN
severity: spec-fixable
confidence: 0.9
hits: 0
linked_cases: []
created_at: 2026-05-07
updated_at: 2026-05-07
---

# Symptom
WebDriver `actions` POST returns HTTP 500 "move target out of bounds" or hangs until the 120s `pointerMove` timeout. Chrome 147 + chromedriver 147 enforce viewport-bounds checks more strictly than prior versions. Source from S5/S6 of the 2026-05-07 fix-batch session.

# Strategy
Replace failing DnD calls with the equivalent context-menu helper:
- `dndFromObjectPanelToContainer('X', 'grid')` → `addObjectToColumns('X')`.
- `dndFromObjectBrowserToDropzone('X', 'pageby')` → `addObjectToPageBy('X')`.
- `reportPageBy.dragAndDropPageByItem(...)` → grid-header context menu `Move > To Page-by`.
- DnD between selectors → `openSelectorContextMenu + clickContextMenuOption('Move') + clickContextMenuOption('To <Target>')`.

DnD UX is no longer validated — note this in the spec comment.

# Known limitations
The infra-level fix is in `pageObjects/base/BasePage.js` (use `getBoundingClientRect()` instead of `getLocation()`). Tracked separately as out-of-scope follow-up S7.

# Example fix
TC85824_1, TC85824_2 — commits `6fdf4b8`, `3d2c3dc` on `fix/batch-20260507`.

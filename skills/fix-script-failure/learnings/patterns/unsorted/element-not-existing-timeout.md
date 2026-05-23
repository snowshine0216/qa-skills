---
id: unsorted/element-not-existing-timeout
category: unsorted
layer: planner-heuristic
error_signatures:
  - element-not-existing-timeout
spec_globs: []
severity: spec-fixable
confidence: 0.5
hits: 1
linked_cases: []
created_at: 2026-05-23
updated_at: 2026-05-23
---
# Symptom
_Auto-drafted from a successful fix on TC85613_6._

# Strategy
_Operator: please polish._

# Example fix
Commit `ba4aad5fe2`. Diff: Remove redundant waitForElementPresence on display:none selector after popup is already confirmed invisible; product now removes the element from DOM instead of setting display:none — CI error: 'element (mstrWaitBox display:none) still not existing after 60000ms'. After waitForElementInvisible succeeds, the popup is confirmed not displayed. Waiting for display:none is a product-implementation detail that changed — element is now removed from DOM rather than hidden in place. Removing the redundant check makes the wait robust across both implementations.

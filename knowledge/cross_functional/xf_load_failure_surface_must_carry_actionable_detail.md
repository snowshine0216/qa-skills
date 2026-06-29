---
pattern_id: xf_load_failure_surface_must_carry_actionable_detail
title: A load-failure state must carry actionable detail — a meaningful message and a retry path — not just a blank or generic error panel
applies_when: feature loads content asynchronously into a surface that can fail (folder/element fetch, lazy node load) AND the failure is shown to the user as an inline or panel error state
skip_if: feature has no asynchronous load that can fail OR a documented decision intentionally shows only a generic non-actionable error
scenario_template: "Force <async_load> on <load_surface> to fail. Inspect the resulting error state. Expectation: the failure surface presents actionable detail — a meaningful message describing what failed (not an empty panel and not a bare generic string) and a way to recover (retry control or a clear next step) — rather than a blank or silent error that leaves the user unable to tell what happened or how to proceed."
placeholders: [async_load, load_surface]
acceptance_invariants: [A failed async load shows a meaningful message identifying what failed, not an empty/blank panel, The error surface offers a recovery path (retry control or clear next step), not a dead end, The error detail is specific enough to distinguish failure causes where the feature can produce more than one, The error state does not leave the surface looking like an empty/zero-result success state]
target_category: Error State and Load Failure Feedback
applies_to_scenario_keywords: [load failure, error, detail, message, retry, blank, empty panel]
applies_to_feature_keywords: [object browser, tree view, data explorer, fetch, report editor]
tier: edge
type: cross_functional
status: draft
created_by: qa-plan-gap-miner
version: 1
created_at: 2026-06-28T09:29:55.701Z
---
## What this pattern is

When an async load fails, showing *that* it failed is necessary but not sufficient — the failure surface must carry actionable detail: a message describing what went wrong and a way to recover. A blank panel or a bare generic error is indistinguishable from an empty-but-successful result and gives the user nothing to act on. The contract is message quality plus a recovery affordance, not merely the presence of an error indicator.

## Why the QA plan typically misses it

Error-recovery scenarios assert that an error state is shown 'rather than a broken or blank tree' and that retry works, but they do not assert the error carries meaningful *detail*. A panel that fails with no detail passes the 'an error is shown' check while still failing the user.

## How to apply

For every async load that can fail, force the failure and assert the surface shows a meaningful, cause-specific message and an explicit recovery path, and that the failed state is visually distinct from an empty-but-successful state.
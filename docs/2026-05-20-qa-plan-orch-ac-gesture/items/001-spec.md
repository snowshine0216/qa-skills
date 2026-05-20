# Item 001 — Figma sub-agent: add `## Trigger Gestures` requirement

**Pointer:** [Task 1, lines 48–189 of the source plan](../../superpowers/plans/2026-05-20-qa-plan-orchestrator-ac-and-gesture-enhancements.md)

## What

Augment the figma-branch prompt inside `buildPhase1ArtifactRequirements` (in `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs`) so the captured Figma evidence file MUST include a `## Trigger Gestures` section: a table with columns `ui_element | actual_gesture | misleading_shorthand`, and a documented `_no trigger gestures captured_` fallback line for the BROWSER_CAPTURE_UNAVAILABLE / no-menus case.

## Why

Downstream Phase 4a will read this section to gate leaf-step gesture wording (no "right-click" when the real gesture is hover→kebab).

## Acceptance criteria

- New test `promptBuilders.figmaGestures.test.mjs` (verbatim from plan) passes.
- Existing `promptBuilders.test.mjs` regression still passes.
- BROWSER_CAPTURE_UNAVAILABLE wording is preserved (additive change).

## Files

- Create: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.figmaGestures.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` (figma branch)

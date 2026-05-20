# Item 002 — Jira sub-agent: three-tier AC extraction

**Pointer:** [Task 2, lines 192–320 of the source plan](../../superpowers/plans/2026-05-20-qa-plan-orchestrator-ac-and-gesture-enhancements.md)

## What

Append a mandatory `## Acceptance Criteria` section requirement to the jira-branch prompt inside `buildPhase1ArtifactRequirements`. Three-tier extraction:
- Tier 1 (`explicit`): bullets/numbered items under a heading containing "Acceptance Criteria" / "AC".
- Tier 2 (`derived`): verb-led behavioral statements scraped from Description.
- Tier 3 (fallback): `_no acceptance criteria found_`.

## Why

Downstream Phase 3 will build an AC↔scenario traceability table; Phase 5a will gate `accept` on every AC being mapped.

## Acceptance criteria

- New test `promptBuilders.acExtraction.test.mjs` passes.
- Existing `promptBuilders.test.mjs` regression still passes.
- Schema rules embedded verbatim per plan.

## Files

- Create: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.acExtraction.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` (jira branch, item 1 of `required`)

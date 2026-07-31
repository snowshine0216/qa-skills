# Final-plan calibration checklist

Use this after Phase 4a has captured evidence and before accepting
`qa_plan_final.md`. Phase 4a may be deliberately expansive; Phases 4b–6 own
final grouping and calibration.

## Target structure

The final plan contains:

1. `## Pre-Requisites` with named fixtures that scenarios reference.
2. `## Coverage Draft` using top layer → subcategory → scenario → atomic
   action → observable verification.
3. `## Journey Synthesis Table`, preserved across later phases without losing
   rows.

Use the design's real surface names. Do not replace them with generic labels
such as “Feature A”.

## Calibration gates

### Keep EndToEnd simple

EndToEnd contains no more than three EndToEnd scenarios per feature surface:
normally one happy path, one interruption, and one error-recovery journey.
Combine related Jira ACs with composite `[AC…]` tags. Move the detailed
per-AC checks into Core Functional Flows without deleting their coverage.

The authoritative sizing rules are in
[e2e-coverage-rules.md](e2e-coverage-rules.md).

### Cover every design-document surface

Every design-document surface appears as its own subcategory under both
EndToEnd and Core Functional Flows. Jira acceptance criteria are evidence, not
the scope ceiling. Use the Phase 5a Design Feature Inventory Audit to catch a
surface that appears in design evidence but not in the draft.

### Keep leaves observable

User-facing verification leaves describe what a tester can observe. Method
names, endpoint names, feature-flag identifiers, privilege strings, and model
fields belong only under scenarios marked `[internal]`. A feature flag may
define setup or a state matrix, but its identifier is not a user-visible
oracle.

### Preserve the canonical layers

All canonical layers from
[phase4b-contract.md](phase4b-contract.md#canonical-top-layer) appear as
top-level nodes. When evidence is thin, use the contract's supported stub or
an explicit evidence-backed rationale; never silently omit a layer.

### Structure Out of Scope

`Out of Scope / Assumptions` is a real scenario tree, not a flat disclaimer:

```text
Out of Scope / Assumptions
  → cohesive subcategory
    → <P3> exclusion or negative scenario
      → reason or atomic action
        → observable result
```

Separate must-not-crash negatives, negative-visibility checks, and explicit
release exclusions when those concerns apply.

### Prove audit completeness

For every source named in a Coverage Audit, count its `##` headings and
require one audit row per heading. Follow the exact table schemas and
row-count self-check in
[subagent-quick-checklist.md](subagent-quick-checklist.md#row-count-self-check-before-submitting).

### Delete speculation

Remove scenarios for undesigned behavior, `TBD` outcomes, and invented
surfaces. An explicit evidence-backed exclusion is better than a fictional
test oracle.

## Quick acceptance pass

- [ ] At most three E2E journeys per feature surface.
- [ ] Each design surface appears under EndToEnd and Core Functional Flows.
- [ ] Granular AC checks displaced from E2E remain in Core Functional Flows.
- [ ] Every canonical layer is populated or explicitly dispositioned.
- [ ] Out of Scope uses executable scenario structure.
- [ ] User-facing leaves contain no internal identifiers.
- [ ] Coverage Audit heading counts match source heading counts.
- [ ] Journey Synthesis rows did not shrink.
- [ ] No speculative or `TBD` behavior remains.

If a check fails, route the correction through the applicable Phase 5a,
Phase 5b, or Phase 6 review contract rather than hand-editing the promoted
final artifact.

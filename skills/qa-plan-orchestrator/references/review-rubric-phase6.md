# Phase 6 Review Rubric

## Purpose

Produce the final layered QA plan after Phase 5b and enforce final-quality structure before promotion.

## Required Inputs

- latest Phase 5b draft
- `review_notes_<feature-id>.md`
- `review_delta_<feature-id>.md`
- `checkpoint_audit_<feature-id>.md`
- `checkpoint_delta_<feature-id>.md`

## Required Outputs

- `drafts/qa_plan_phase6_r<round>.md`
- `context/quality_delta_<feature-id>.md`

## Final Layering

1. central topic
2. canonical top category
3. subcategory
4. scenario
5. atomic action chain
6. observable verification leaves

## Coverage Rule

- preserve reviewed coverage scope from Phase 5b unless an explicit exclusion is carried with evidence
- preserve support-derived scenarios, Workstation functionality scenarios, and Library-vs-Workstation gap scenarios through the final cleanup pass
- preserve pack-backed scenarios through the final cleanup pass and record that preservation explicitly in `quality_delta_<feature-id>.md`

## Minimum Scenario Count per Canonical Top Layer

The validator enforces `minScenariosPerCanonical = 2`. Every canonical top-layer block that
appears in the final draft **must contain at least 2 executable scenario lines** (lines matching
`* <P` at indent 8). If a top layer has only 1 scenario after the Phase 5b draft, you must:

1. Add a second scenario in the same top layer (additive — no removal).
2. If no second scenario is evidenced, consider merging the single scenario into a closely
   related top layer and removing the sparse layer from the final draft entirely.
3. **Do not leave a canonical top layer with exactly 1 scenario** — the validation gate will
   reject the draft.

Example failure message (so you can self-detect before writing):
```
Final draft top layer "Performance / Resilience" has 1 scenario line(s) but requires at least 2.
```

## Required `quality_delta_<feature-id>.md` Sections

- `## Final Layer Audit`
- `## Few-Shot Rewrite Applications`
- `## Exceptions Preserved`
- `## Verdict`

The final layer audit must explicitly note that support-derived coverage and deep-research-backed coverage were preserved.
When `coverage_ledger_<feature-id>.json` contains pack-backed candidates, `quality_delta_<feature-id>.md` must explicitly state that pack-backed scenarios were preserved.

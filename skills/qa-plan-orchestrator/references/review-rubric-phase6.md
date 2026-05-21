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

## E2E Sizing Rule (per feature surface)

EndToEnd is for golden journeys, not per-AC step-by-step verification. Each feature surface enumerated in `## Design Feature Inventory Audit` gets at MOST 3 EndToEnd scenarios — typically one per required journey type (`[happy-path]`, `[interruption]`, `[error-recovery]`). When the source AC inventory has more AC rows than the 3-per-feature E2E budget, consolidate AC's that share a golden journey into a single E2E scenario with composite tag `[AC1,AC3,AC4,AC5,AC12]`, and move the granular per-AC step-by-step verification into Core Functional Flows.

### Refactor procedure when input draft is bloated

If the input draft (from Phase 5b) has more than 3 EndToEnd scenarios for one feature surface (a common artifact of "one E2E per AC" authoring in Phase 4a):

1. Identify AC's that share a single golden journey for that feature surface.
2. Author one consolidated `* <P1> [happy-path] [AC1,AC3,AC4,AC5,AC12] …` scenario whose chain ends at the same observable outcome the individual AC scenarios shared.
3. Move each of the displaced per-AC scenarios into Core Functional Flows under a feature-level subcategory, preserving the original `[AC<N>]` tag on its title so the AC coverage audit still finds it.
4. Update every Journey Synthesis Table chain segment that referenced a displaced scenario title.
5. Record the move in `## Few-Shot Rewrite Applications` in `quality_delta_<feature-id>.md`.

The acceptance gate enforces that no single feature surface ends with more than 3 EndToEnd scenarios in the final draft. The Journey Synthesis Table must still cover happy-path / interruption / error-recovery for each feature surface (either by per-feature rows or by clear shared-journey rows).

## Core Functional Flows Depth Rule (per feature surface)

Core Functional Flows is where detail lives. For each feature surface enumerated in `## Design Feature Inventory Audit`, Core Functional Flows MUST cover:

- Every distinct design component / mechanism named in confluence_design §3 (entry points, destination cases, subtype coverage, mixin behaviors, etc.)
- Every row in any §5.1 testing-suggestion table for that feature surface
- Edge cases noted in confluence_design "Edge Cases and Risk Notes" that are not already in Error Handling / Recovery

If a feature surface has fewer than 4 Core Functional Flows scenarios while the design enumerates more than 4 components, REFACTOR by adding scenarios derived from design §3 and §5.1 — do not shrink the feature surface. Record additions in `## Few-Shot Rewrite Applications`.

## Required `quality_delta_<feature-id>.md` Sections

- `## Final Layer Audit`
- `## Few-Shot Rewrite Applications`
- `## Exceptions Preserved`
- `## Verdict`

The final layer audit must explicitly note that support-derived coverage and deep-research-backed coverage were preserved.
When `coverage_ledger_<feature-id>.json` contains pack-backed candidates, `quality_delta_<feature-id>.md` must explicitly state that pack-backed scenarios were preserved.

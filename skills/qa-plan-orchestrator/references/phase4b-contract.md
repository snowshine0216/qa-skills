# Phase 4b Contract

## Purpose

Group the Phase 4a draft into the canonical top-layer taxonomy without merging away scenario granularity.

## Required Inputs

- latest `drafts/qa_plan_phase4a_r<round>.md`
- any supporting `context/` artifacts needed to justify grouping decisions
- `context/artifact_lookup_<feature-id>.md` so the round can record what it read

## Required Output

- `drafts/qa_plan_phase4b_r<round>.md`

## Output Shape

- preserve the XMindMark central topic line
- group scenarios under canonical top-layer categories
- preserve the subcategory layer between top layer and scenario
- preserve scenario nodes, atomic action chains, and observable verification leaves
- **preserve the `## Journey Synthesis Table` verbatim** — copy it from the Phase 4a draft as-is; do not drop or truncate it (validator enforces row count ≥ Phase 4a row count)
- grouping and refactor may not silently shrink coverage
- when `coverage_ledger_<feature-id>.json` contains pack-backed candidates, grouping must not drop or merge scenarios that trace to those candidates
- do not apply few-shot cleanup in this phase; Phase 6 owns the final few-shot rewrite pass
- **do not append `## Usage` inside the draft artifact file** — Usage reporting belongs only in the agent's return message, not in the `.md` file written to disk

## Canonical Top Layer

- `EndToEnd`
- `Core Functional Flows`
- `Error Handling / Recovery`
- `Regression / Known Risks`
- `Compatibility`
- `Security`
- `i18n`
- `Accessibility`
- `Performance / Resilience`
- `Out of Scope / Assumptions`

## Layering Rules

- top category
- subcategory
- scenario
- atomic action chain
- observable verification leaves

## Bounded Research Rule

- Use local run artifacts first.
- When grouping evidence is still insufficient, do at most one bounded supplemental research pass.
- Save any new research artifact under `context/` using the `research_phase4b_<feature-id>_*.md` pattern.
- Update `artifact_lookup_<feature-id>.md` for the artifacts read in the round.

## Anti-Compression Rule

- Do not merge distinct Workstation-only and Library-gap scenarios when their outcomes or risks differ.
- Relation-map-derived support risks must remain visible after canonical grouping.

When a scenario does not fit a canonical layer, preserve the original grouping and add:

```md
<!-- top_layer_exception: kept under original grouping because no canonical layer fit without losing meaning -->
```

## Subcategory Cohesion Rule

- When a subcategory name from the Phase 4a input contains scenarios touching multiple
  concerns (e.g., happy-path states + error states), keep the ENTIRE subcategory under
  ONE canonical top layer based on its primary concern.
- Do not split a Phase 4a subcategory across multiple top layers.
- Exception: em-dash variant subcategories share a prefix but differ after ` — ` (e.g.,
  "File Type Validation — Supported Types" vs "File Type Validation — Unsupported
  Extensions"). These are distinct subcategories and may go to different top layers.
- The primary concern of a subcategory is the concern that the majority of its scenarios
  address, or the concern matching its name (e.g., "File Upload States" primarily concerns
  upload state management, not error handling, even when some states are error states).

## Standard QA Checklist Sections

After grouping all Phase 4a scenarios, append the following stub sections if not already
covered by evidence-derived content. Read `references/standard-qa-checklist.md` for
full requirements.

Required for `user_facing` features:
- `Platform` — sub-items: Workstation (always), iOS and Android (when mobile-applicable)
- `Upgrade` — sub-item: version-range stub (e.g., `pre26.04`)
- `UI Responsive` — sub-items: Mobile View, Tablet View (when the feature has UI)
- `Pendo` — sub-item: Analytics Tracking Verification

These sections use stub format (subcategory labels only, no `<P1>/<P2>` scenarios required)
unless source evidence warrants full scenario chains. Stubs do not require exception
comments — they are allowed top-layer labels alongside the canonical set.

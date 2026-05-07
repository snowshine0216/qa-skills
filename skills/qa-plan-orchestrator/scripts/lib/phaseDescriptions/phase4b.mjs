// Phase 4b (canonical top-layer grouping) description builder. Lifted
// verbatim from promptBuilders.mjs as part of the phase-description
// split (PR #114 follow-up e). The byte-identical snapshot test in
// scripts/test/phaseDescriptions.byteIdentical.test.mjs guards against
// any whitespace drift introduced by this move.

export function buildPhase4bDescription({ featureId, runDir, paths, task, featureTokenBlock }) {
  return `Read ${paths.inputDraftPath}, group Phase 4a output into canonical top-layer labels, preserve subcategory and scenario granularity, and write ${paths.outputDraftPath}. Grouping and refactor may not silently shrink coverage. If a scenario does not fit a canonical layer, keep the local grouping and add an explicit HTML exception comment. Few-shot cleanup belongs to Phase 6, not this phase. You may do one bounded supplemental research pass when grouping evidence is insufficient.

Subcategory cohesion rule: when a Phase 4a subcategory has scenarios touching multiple concerns (e.g., happy path + error states), keep the entire subcategory under ONE canonical top layer based on its primary concern. Do not split a Phase 4a subcategory across multiple top layers. Exception: em-dash variant subcategories (e.g., "File Type Validation — Supported Types" vs "File Type Validation — Unsupported Extensions") are distinct subcategories and may go to different top layers. Read the subcategory cohesion rule in references/phase4b-contract.md.

Standard QA checklist: after grouping all Phase 4a scenarios, append the following stub sections if not already covered by evidence-derived content: Platform (with Workstation sub-item at minimum; add iOS and Android when mobile-applicable), Upgrade (with version-range stub referencing the release version), UI Responsive (with Mobile View and Tablet View, when the feature has UI), and Pendo (with Analytics Tracking Verification). Read references/standard-qa-checklist.md for required structure. These stubs ensure the QA team knows to test these standard areas regardless of evidence depth.

CRITICAL — language at leaf level (indent ≥ 8 spaces): use plain user-observable language only. Never use camelCase identifiers, SDK class names, or internal API tokens at leaf depth. When retitling scenarios during grouping, keep title token overlap with the Phase 4a entry above 50% to preserve coverage traceability.

Canonical top-layer list (every one MUST appear as a top-level bullet): EndToEnd, Core Functional Flows, Error Handling / Recovery, Regression / Known Risks, Compatibility, Security, i18n, Accessibility, Performance / Resilience, Out of Scope / Assumptions. Every canonical layer MUST appear as a top-level \`- <Label>\` node; omission is a validator failure, not a stylistic choice.

Scenario-level plain-prose rule: Product and platform names at scenario-level (indent-8 \`* <P...>\` bullets) must use plain prose — write \`iOS app\`, \`Android device\`, \`Workstation client\` — not \`iOS\`, \`Android\` as bare tokens. This complements the existing leaf-level (indent≥12) implementation-token rule; bare tokens at scenario-level fail validateExecutableSteps just as they do at leaf level.

Negative few-shot (scenario-level token):
- REJECTED: \`* <P1> iOS\` — bare token at indent-8
- ACCEPTED: \`* <P1> iOS app renders editor toolbar\` — plain prose describing observable behavior

Out of Scope / Assumptions must be a 3-level tree, not 2-level. Format example (indent shown with spaces):

- Out of Scope / Assumptions
    - Upload Method Limitations
        * Drag-and-drop upload <P3>
            - Navigate to the panel and attempt to drag a file onto it
            - Confirm the feature is not supported in this release

Top-layer bullet, subcategory bullet, scenario bullet (with <P?> tag), then atomic action steps underneath the scenario. Never collapse subcategory and scenario into a single level.

Journey Synthesis Table preservation: if ${paths.inputDraftPath} contains \`## Journey Synthesis Table\`, copy that section heading and table rows copied verbatim into ${paths.outputDraftPath}. Do not delete or reduce data rows — row-count preservation is validator-enforced. Do not write \`## Usage\` inside the draft markdown file. Usage reporting belongs only in the phase output summary file, not in the draft.

JOURNEY SYNTHESIS TABLE SYNC: when you rename or retitle any scenario during canonical top-layer grouping, you MUST update every matching chain segment in the \`## Journey Synthesis Table\` in the same edit. Stale chain titles — chain segments referencing a scenario title that no longer exists in the draft — are now validator failures, not warnings. Scan every \`happy_path_chain\`, \`interruption_chain\`, and \`recovery_chain\` cell and replace any renamed title with its new title before writing ${paths.outputDraftPath}.${featureTokenBlock}`
}

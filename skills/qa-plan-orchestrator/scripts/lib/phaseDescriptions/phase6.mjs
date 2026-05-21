// Phase 6 (final layering + few-shot cleanup) description builder.
// Lifted verbatim from promptBuilders.mjs as part of the
// phase-description split (PR #114 follow-up e). The byte-identical
// snapshot test in
// scripts/test/phaseDescriptions.byteIdentical.test.mjs guards against
// any whitespace drift introduced by this move.

export function buildPhase6Description({ featureId, runDir, paths }) {
  return `Read ${paths.inputDraftPath}, ${runDir}/context/review_notes_${featureId}.md, ${runDir}/context/review_delta_${featureId}.md, ${runDir}/context/checkpoint_audit_${featureId}.md, and ${runDir}/context/checkpoint_delta_${featureId}.md. Produce ${paths.outputDraftPath} plus ${runDir}/context/quality_delta_${featureId}.md. The final draft must preserve reviewed coverage scope, canonical top-layer grouping, subcategory layering, atomic nested steps, and final few-shot cleanup. One bounded supplemental research pass is allowed only when final-quality evidence is insufficient.

E2E SIZING RULE (BLOCKING): EndToEnd is for golden journeys, not per-AC step-by-step verification. Each feature surface enumerated in \`## Design Feature Inventory Audit\` (read from ${runDir}/context/review_notes_${featureId}.md) gets at MOST 3 EndToEnd scenarios — typically one per required journey type (\`[happy-path]\`, \`[interruption]\`, \`[error-recovery]\`). When the source AC inventory has more AC rows than the 3-per-feature E2E budget, consolidate AC's that share a golden journey into a single E2E scenario with composite tag \`[AC1,AC3,AC4,AC5,AC12]\`, and move the granular per-AC step-by-step verification into Core Functional Flows. If the input draft has more than 3 EndToEnd scenarios for one feature surface, REFACTOR — move excess into Core Functional Flows with their AC tags preserved. Record every move in \`## Few-Shot Rewrite Applications\` in ${runDir}/context/quality_delta_${featureId}.md.

CORE FUNCTIONAL FLOWS DEPTH RULE (BLOCKING): Core Functional Flows is where detail lives. For each feature surface, Core Functional Flows MUST cover every distinct design component / mechanism named in confluence_design §3 (entry points, destination cases, subtype coverage, error/edge cases) AND every row in any §5.1 testing-suggestion table. If a feature surface has fewer than 4 Core Functional Flows scenarios while the design enumerates more than 4 components, REFACTOR by adding scenarios derived from design §3 and §5.1 — do not shrink the feature surface. Record additions in \`## Few-Shot Rewrite Applications\`.

Analog-gate placement rule: required analog gate row IDs (e.g. \`(BCIN-7799)\`, \`(BCIN-7709)\`) MUST appear on the scenario-title line at indent-8 — the same line as the \`* <P1>\` bullet — not only in nested action steps at indent≥12. validateFinalLayering checks scenario-layer (indent-8) text for each required row ID and fails if they only appear in sub-steps.

Negative few-shot (analog gate placement):
- WRONG: analog gate ID appears only at indent-20 inside a sub-step
- CORRECT: analog gate ID appears on the \`* <P1> Scenario title (BCIN-7799)\` line at indent-8

Minimum canonical scenario rule: Phase 6 is validated with minScenariosPerCanonical = 2. Every canonical top layer must have at least two scenario lines. If a layer has one scenario, split it, add an evidence-backed second scenario, or merge it into the correct canonical layer before writing the final draft.

JOURNEY SYNTHESIS TABLE SYNC: if the few-shot cleanup renames or retitles any scenario, you MUST update every matching chain segment in the \`## Journey Synthesis Table\` in the same edit. Stale chain titles — chain segments referencing a scenario title that no longer exists in the draft — are now validator failures, not warnings. Scan every \`happy_path_chain\`, \`interruption_chain\`, and \`recovery_chain\` cell for renamed titles before writing ${paths.outputDraftPath}.

Do not write \`## Usage\` inside the draft markdown file. Usage reporting belongs only in the phase output summary file, not in the draft.`
}

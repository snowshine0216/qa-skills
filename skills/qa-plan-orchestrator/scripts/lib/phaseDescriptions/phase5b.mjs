// Phase 5b (shipment-readiness checkpoint review) description builder.
// Lifted verbatim from promptBuilders.mjs as part of the
// phase-description split (PR #114 follow-up e). The byte-identical
// snapshot test in
// scripts/test/phaseDescriptions.byteIdentical.test.mjs guards against
// any whitespace drift introduced by this move.
//
// The review rubric path is plumbed in via paths.reviewRubricPath so
// this module stays pure and so the canonical skill-root override
// contract (FQPO_CANONICAL_SKILL_ROOT, applied by getSkillRoot in
// workflowState.mjs) is honored through promptBuilders.resolvePhasePaths.

export function buildPhase5bDescription({ featureId, runDir, paths }) {
  return `Read ${paths.inputDraftPath}, ${runDir}/context/review_notes_${featureId}.md, and ${runDir}/context/review_delta_${featureId}.md. Evaluate every checkpoint from ${paths.reviewRubricPath}, refactor the plan when checkpoint gaps are fixable, and write ${runDir}/context/checkpoint_audit_${featureId}.md, ${runDir}/context/checkpoint_delta_${featureId}.md, and ${paths.outputDraftPath}. Do not remove, defer, or move a concern to Out of Scope unless source evidence or explicit user direction requires it. Include a Release Recommendation, use one bounded supplemental research pass only when checkpoint evidence is insufficient, and end checkpoint_delta with one of: accept, return phase5a, or return phase5b.`
}

// Pure-ish edge: prompt for the qa-spine-resolver agent's REFINE re-resolution
// (spec §5 step 2). Points at the prior spine (extend, don't discard) plus the
// same jira/confluence/registry/taxonomy inputs the agent's own role
// definition documents — mirrors spineResolverInputs.mjs's
// buildSpineResolverPrompt, minus feature-type re-decision (already pinned by
// phase 2.5; refine only refreshes dimensions, it never re-routes). Moved
// verbatim out of refine.mjs (batch-7, step 5: spine refresh).
import { join } from 'node:path'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'

export function buildRefineSpineResolvePrompt({ featureId, runDir, decision, capabilityMatrixPaths = [], capabilitySlug = null, resolutionPath }) {
  const d = decision || {}
  return [
    `Re-resolve the coverage spine for ${featureId} against newly-arrived --refine evidence.`,
    '',
    'Feature decision (already decided by the orchestrator — do NOT re-decide it):',
    `  feature_type: ${d.feature_type ?? 'null'}`,
    `  capability_applicability: ${d.capability_applicability ?? 'null'}`,
    `  legacy_reference: ${d.legacy_reference ?? 'null'}`,
    `  source: ${d.source ?? 'unknown'}`,
    '',
    'Inputs (read directly):',
    `  - ${join(runDir, 'coverage_spine.json')} (the prior spine — extend/refresh it against new evidence, do not drop confirmed rows without contradicting evidence)`,
    `  - ${join(runDir, 'context', `jira_issue_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `confluence_design_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', 'spine_source_obligations.json')} (accepted source obligation universe)`,
    `  - ${join(runDir, 'context', 'spine_source_review.json')} (independent source review)`,
    `  - ${join(runDir, 'context')} (scan for newly-arrived files — late Figma captures, operator supplements)`,
    ...capabilityCitationLines({ capabilityMatrixPaths, capabilitySlug }),
    `  - ${join(getSkillRoot(), 'references', 'surface-coordinates.md')} (Surface-coordinate registry — select {token, modes, def} verbatim)`,
    `  - ${join(getSkillRoot(), 'references', 'interrogation-taxonomy.md')} (backstop axes/values)`,
    '',
    `Write the refreshed coverage spine (same schema as coverage_spine.json) to: ${resolutionPath}`,
    `Write refreshed exact obligation bindings to: ${join(runDir, 'context', 'spine_obligation_bindings.review-attempt.json')}`,
  ].join('\n')
}

// Pure: the same capability input + citation contract the fresh leg injects
// (Item 2.3) — a `required` refine must see the article and the token rule, and a
// not-applicable one must see neither.
function capabilityCitationLines({ capabilityMatrixPaths, capabilitySlug }) {
  if (!capabilityMatrixPaths.length || !capabilitySlug) return []
  return [
    ...capabilityMatrixPaths.map((p) => `  - ${p} (Capability-matrix article — its "## Capability matrix" section is SOURCE #1 for dimension/value enumeration, scoped-trusted for enumeration ONLY)`),
    `  Citing the capability matrix: every dimension lifted from that article MUST carry the token \`capability:${capabilitySlug}#<stanza-id>\` in its \`source\` field (platform_matrix entries: \`provenance\`). The dimension's \`id\` must be exactly the stanza id or its per-axis expansion \`<stanza-id>-<axis>\`, and its \`values\` must be a non-empty SUBSET of that stanza's values.`,
  ]
}

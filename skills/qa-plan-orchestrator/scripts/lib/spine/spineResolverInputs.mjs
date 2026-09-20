// Spine-resolver input assembly + prompt for phase 2.5. Pure helpers first, thin
// I/O edges last — each < 20 lines.
//
// ADR 0025 deleted every inference helper that used to live here
// (buildKeywordSignal, extractTypedJiraLinks, readParityEvidenceText,
// readRoutingEvidence): with no tiers there is no evidence to assemble for a
// routing decision. The decision arrives already made, from decisionContext.mjs.
// The parity-map read/write boundary is parityMapStore.mjs.
//
// Mechanical spine value sanitization/per-axis expansion lives in
// spineValueTransforms.mjs; capability slug/article resolution lives in
// capabilitySlugResolution.mjs; the sibling-plans/capability-citation prompt
// blocks live in spineResolverPromptBlocks.mjs. This module is the
// composition root: prompt assembly + the readSpineContractInputs I/O edge,
// re-exporting each leg's names for existing consumers
// (finalizeSpineContract.mjs, decisionContext.mjs) that import them from
// this facade.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'
import { parseTaxonomyAxisValues } from './spineTaxonomyCoverage.mjs'
import { manifestDigest } from '../sibling/manifest.mjs'
import { sanitizeSpineValue } from './spineValueNormalizers.mjs'
import { renderRecordedCollapseDecisions } from './collapseDecisionIdentity.mjs'
import {
  resolveKnowledgeDir,
  capabilityArticleCandidatePath,
  resolveCapabilitySlug,
  resolveCapabilityMatrixPaths,
} from '../capability/capabilitySlugResolution.mjs'
import { selectedSiblingArtifactAbsolutePaths, siblingPlansBlock, siblingPlansDisabled, capabilityBlock, modeStateBankBlock, valueEquivalenceBlock, resolverSchemaContractBlock } from './spineResolverPromptBlocks.mjs'
import { readSpineEvidenceInputs } from '../spineEvidence/readSpineEvidenceInputs.mjs'
import { buildSpineContractInputResult } from './spineContractInputResult.mjs'

// Re-exported for the existing consumers that import it from here. The
// definition moved to the cycle-free leaf module so capabilityProvenance can
// reconstruct per-axis ids with the SAME function this module generates them
// with, instead of a drifting copy.
export { sanitizeSpineValue }

// Re-exported: physical home is spineValueTransforms.mjs.
export { applySpineValueSanitizer, sanitizePlatformMatrixTokens, expandPerAxisDimensions } from './spineValueTransforms.mjs'

// Re-exported: physical home is capabilitySlugResolution.mjs.
export { resolveKnowledgeDir, capabilityArticleCandidatePath, resolveCapabilitySlug, resolveCapabilityMatrixPaths }

// Re-exported: physical home is spineResolverPromptBlocks.mjs.
export { selectedSiblingArtifactAbsolutePaths }

// Capability-article parsing moved to capabilityArticle.mjs (Item 3.5), which
// subtracts `## Unconfirmed` values and returns a typed diagnosis instead of
// collapsing every fault to [].

// Fix round 1, Finding 3: ENOENT (the file legitimately does not exist yet) is
// the expected common case and stays silent. Any OTHER error (EACCES, EISDIR,
// a transient FS fault, etc.) used to vanish the same way; non-ENOENT failures
// now log a loud "degraded, not silent" warning and still degrade to null
// (never throw). Persisted operator ANSWERS never take this path — those go
// through parityMapStore.mjs, which fails closed.
async function readOptional(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    console.warn(`[phase2.5] ${path} unreadable (${err.message}) — treating as absent (degraded, not silent)`)
    return null
  }
}

// Edge: assembles the qa-spine-resolver agent task prompt. Names the feature
// DECISION (already made — the agent must NOT re-decide it, ADR 0025) and points
// at the context/reference inputs from the agent definition. `siblingManifest` is
// the CURRENT generation's parsed `_fetch.json` (or null — spec §8/Task 16: no
// manifest or empty selection means "no sibling plans", never a directory to
// glob). `outputPath` defaults to coverage_spine.json but is overridden for an
// attempt-scoped dispatch (spec §8's digest-mismatch resolve leg writes to
// coverage_spine_resolution_attempts/... instead).
export function buildSpineResolverPrompt({ featureId, runDir, decision, collapseDecisions = {}, capabilityMatrixPaths = [], capabilitySlug = null, siblingManifest = null, outputPath, roundFeedbackPath = null, siblingPlansOff = siblingPlansDisabled() }) {
  const d = decision || {}
  const repoRoot = join(getSkillRoot(), '..', '..')
  const recordedCollapses = renderRecordedCollapseDecisions(collapseDecisions)
  return [
    `Resolve the coverage spine for ${featureId}.`,
    '',
    'Feature decision (already decided by the orchestrator — do NOT re-decide it):',
    `  feature_type: ${d.feature_type ?? 'null'}`,
    `  capability_applicability: ${d.capability_applicability ?? 'null'}`,
    `  legacy_reference: ${d.legacy_reference ?? 'null'}`,
    `  source: ${d.source ?? 'unknown'}`,
    '',
    'Inputs (read directly):',
    `  - ${join(runDir, 'context', `jira_issue_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `jira_related_issues_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `confluence_design_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `design_contracts_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `github_diff_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `github_traceability_${featureId}.md`)}`,
    `  - ${join(runDir, 'context', `github_raw_diff_${featureId}`, 'index.md')} and every part explicitly selected by that index`,
    `  - ${join(runDir, 'context', 'spine_source_manifest.json')}`,
    `  - ${join(runDir, 'context', 'spine_source_obligations.json')}`,
    `  - ${join(runDir, 'context', 'spine_source_review.json')} (accepted and hash-current normally; needs_clarification is valid only for an evidence-bound typed unresolved applicability obligation)`,
    'Preserve every typed unresolved applicability obligation as unresolved with its exact targets/evidence until an accepted decision resolves it; do not reject the valid pending source-review state.',
    `  - ${join(runDir, 'context', `wiki_knowledge_${featureId}.md`)} (phase-0 wiki knowledge — UNTRUSTED hints; never overrides primary evidence)`,
    ...capabilityBlock({ capabilityMatrixPaths, capabilitySlug }),
    `  - ${join(getSkillRoot(), 'references', 'surface-coordinates.md')} (Surface-coordinate registry — select {token, modes, def} verbatim)`,
    `  - ${join(getSkillRoot(), 'references', 'interrogation-taxonomy.md')} (backstop axes/values)`,
    '',
    ...modeStateBankBlock(),
    '',
    ...resolverSchemaContractBlock(),
    '',
    ...valueEquivalenceBlock(),
    ...(recordedCollapses ? [
      '',
      'Recorded collapse decisions (operator rulings; apply them exactly):',
      recordedCollapses,
      'A reject means you must not propose that semantic equivalence again, even if dimension or class labels differ.',
    ] : []),
    '',
    ...siblingPlansBlock({ featureId, runDir, siblingManifest, repoRoot, disabled: siblingPlansOff }),
    ...(roundFeedbackPath ? ['', `Prior resolver feedback (read and address before writing): ${roundFeedbackPath}`] : []),
    '',
    `Write the coverage spine JSON (schema in your role definition) to: ${outputPath || join(runDir, 'coverage_spine.json')}`,
    `Write exact source-obligation bindings to: ${join(runDir, 'context', 'spine_obligation_bindings.json')}`,
    'Every source obligation must have one represented, equivalent, excluded, or unresolved binding. Represented targets name exact live dimension/value pairs or interaction IDs.',
  ].join('\n')
}

// I/O edge (ship-blocked fix round 1, P1-D): read + JSON.parse, returning a
// three-way diagnosis instead of collapsing ENOENT (legitimately nothing to
// fetch) and a real read/parse error (evidence LOST) to the same null —
// deriveSiblingAccounting needs to tell them apart so a lost sibling manifest
// is recorded as `unreachable`, not misfiled as `not-applicable`. Mirrors
// refine.mjs's loadSpineWithDiagnosis pattern.
async function readJsonWithDiagnosis(path) {
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return { status: 'absent', value: null, error: null }
    console.warn(`[phase2.5] ${path} unreadable (${err.message}) — sibling_plans source_accounting will be marked unreachable (degraded, not silent)`)
    return { status: 'error', value: null, error: err.message }
  }
  try {
    return { status: 'ok', value: JSON.parse(raw), error: null }
  } catch (err) {
    console.warn(`[phase2.5] ${path} is not valid JSON (${err.message}) — sibling_plans source_accounting will be marked unreachable (degraded, not silent)`)
    return { status: 'error', value: null, error: `not valid JSON: ${err.message}` }
  }
}

// I/O edge (item 002): assemble the inputs deriveSourceAccounting + the v2
// validation context need — the sibling _fetch.json manifest, the taxonomy
// reference (readability + parsed axis values), and the capability slug/paths.
// Every evidence pointer is relativized to a repo-root-relative POSIX string
// (RD-Q8: never leak an absolute homedir into the committed per-run spine).
export async function readSpineContractInputs({ featureId, runDir, decision, parityMapEntry, capabilityMatrixPaths, stanzas, dimensions, consumed, env = process.env }) {
  const repoRoot = join(getSkillRoot(), '..', '..')

  const manifestAbs = join(runDir, 'context', `sibling_plans_${featureId}`, '_fetch.json')
  const manifestDiagnosis = await readJsonWithDiagnosis(manifestAbs)
  const spineEvidenceInputs = await readSpineEvidenceInputs(runDir)

  // Gap 2: the slug follows the DECIDED applicability. When gated off, the slug
  // is null and `gatedReason` explains why in the accounting entry.
  const { slug, reason: gatedReason } = resolveCapabilitySlug({ decision, parityMapEntry })
  const resolvedAbs = Array.isArray(capabilityMatrixPaths) ? capabilityMatrixPaths[0] : null
  const candidateAbs = capabilityArticleCandidatePath(slug, resolveKnowledgeDir(env))

  const taxonomyAbs = join(getSkillRoot(), 'references', 'interrogation-taxonomy.md')
  const taxonomyText = await readOptional(taxonomyAbs)
  const taxonomyAxisValues = taxonomyText != null ? parseTaxonomyAxisValues(taxonomyText) : null

  // Task 16 (spec §8): expose the CURRENT manifest's selected-artifact absolute
  // paths + pure digest for downstream injection/validation — the digest gate
  // (siblingSpineGate.mjs) and the prompt builder both need this same manifest
  // read, so it is computed once here rather than re-read per consumer. Pure
  // manifestDigest() (not the stricter I/O validateSiblingManifest) so a legacy
  // (pre-schema_version-2) manifest still gets SOME stable digest rather than none.
  const siblingManifestDigest = manifestDiagnosis.value ? manifestDigest(manifestDiagnosis.value) : null
  const siblingSelectedArtifactPaths = selectedSiblingArtifactAbsolutePaths(manifestDiagnosis.value, repoRoot)

  return buildSpineContractInputResult({
    repoRoot, manifestAbs, manifestDiagnosis, featureId, slug, gatedReason, resolvedAbs, candidateAbs,
    dimensions, stanzas, consumed, taxonomyAbs, taxonomyText, taxonomyAxisValues, siblingManifestDigest,
    siblingSelectedArtifactPaths, decision, spineEvidenceInputs,
  })
}

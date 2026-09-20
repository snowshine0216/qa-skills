// I/O edge (ship-blocked fix round 1, P0-C; round 2, F2; Item 4.4): assembles
// the refine leg's finalization INPUTS the SAME way runPhase2_5.mjs does
// (reuses readSpineContractInputs), then calls the shared
// finalizeSpineContract.mjs pipeline — merge, sanitize, expand, provenance,
// accounting, and the v2 stamp all live there now (Item 4.4), not here. The
// decision arrives ALREADY resolved, through the shared resolveDecisionContext
// (revision 13) — this leg no longer reaches for the map entry on its own,
// which is exactly how Gap 2's stale-map call site (refine.mjs:515) drifted
// from the fresh leg's. Moved verbatim out of refine.mjs (batch-7, step 5:
// spine refresh) — this is resolveRefineSpine.mjs's default `contextBuilder`.
import { readCapabilityMatrixArticle } from '../capability/capabilityArticle.mjs'
import { readSpineContractInputs } from '../spine/spineResolverInputs.mjs'
import { finalizeSpineContract } from '../spine/finalizeSpineContract.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { join } from 'node:path'

export async function buildRefineValidationContext({ featureId, runDir, decisionContext, resolved, staleSpine }) {
  const { decision, mapEntry, capabilityMatrixPaths } = decisionContext
  const article = capabilityMatrixPaths[0]
    ? await readCapabilityMatrixArticle(capabilityMatrixPaths[0])
    : { readStatus: 'absent', stanzas: [], diagnostics: [] }
  for (const d of article.diagnostics) console.warn(`[refine] ${d.code}${d.message ? `: ${d.message}` : ''}`)
  // A required article that cannot be parsed is a stale-retain for refine (the
  // fresh leg hard-fails instead) — never a silent [] that finalizes with no
  // evidence.
  if (article.readStatus !== 'ok' && article.readStatus !== 'absent' && decision.capability_applicability === 'required') {
    throw new Error(`REFINE_CAPABILITY_ARTICLE_${article.readStatus.toUpperCase()}: ${capabilityMatrixPaths[0]} (${article.diagnostics.map((d) => d.code).join(', ')})`)
  }

  const { sourceInputs, taxonomyAxisValues, spineEvidenceInputs } = await readSpineContractInputs({
    featureId,
    runDir,
    decision,
    parityMapEntry: mapEntry,
    capabilityMatrixPaths,
    stanzas: article.stanzas,
    dimensions: resolved.dimensions,
  })
  const task = await readJson(join(runDir, 'task.json'), {})

  const result = finalizeSpineContract({
    candidateSpine: resolved,
    priorSpine: staleSpine,
    operatorOverrides: staleSpine.operator_overrides || { added: [], excluded: [] },
    decisionContext,
    capabilityArticle: { ...sourceInputs.capability, stanzas: article.stanzas },
    siblingManifest: sourceInputs.sibling,
    taxonomy: { ...sourceInputs.taxonomy, axisValues: taxonomyAxisValues },
    mode: 'refine',
    obligationLedger: spineEvidenceInputs.obligations.value,
    obligationBindings: spineEvidenceInputs.bindings.value,
    strictSpineEvidence: task.spine_coverage_contract_version === 1,
  })

  // Gap 4: the refine leg credits by the SAME contextual proof as the fresh leg,
  // over the full candidate spine (not dimensions alone — platform_matrix
  // provenance counts too). Printed unconditionally here (mirrors the fresh
  // leg), before resolveRefineSpine decides whether to reject the round.
  for (const err of result.diagnostics.capabilityErrors) {
    console.warn(`[refine] CAPABILITY_PROVENANCE_INVALID: dimension "${err.dimensionId}" cites ${err.token} but ${err.reason}`)
  }

  return result
}

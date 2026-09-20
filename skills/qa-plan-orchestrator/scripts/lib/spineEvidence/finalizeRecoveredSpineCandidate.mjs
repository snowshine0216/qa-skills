import { readCapabilityMatrixArticle } from '../capability/capabilityArticle.mjs'
import { resolveDecisionContext } from '../featureRouting/decisionContext.mjs'
import { finalizeSpineContract } from '../spine/finalizeSpineContract.mjs'
import { readSpineContractInputs } from '../spine/spineResolverInputs.mjs'
import { siblingPlansDisabled } from '../spine/spineResolverPromptBlocks.mjs'
import { enforceCollapseConfirmation } from '../spine/collapseGate.mjs'
import { buildSiblingCitationFeedback } from '../spine/siblingCitationFeedback.mjs'
import { loadState } from '../workflowState/runStateIO.mjs'

function diagnosticFailures(diagnostics) {
  return [
    ...(diagnostics.errors ?? []),
    ...(diagnostics.capabilityErrors ?? []).map((row) => `CAPABILITY_PROVENANCE_INVALID: ${row.dimensionId} ${row.reason}`),
    ...(diagnostics.requiredConsumption ? [diagnostics.requiredConsumption.message] : []),
    ...(diagnostics.siblingErrors ?? []).map((row) => `SPINE_SIBLING_PROVENANCE_INVALID: ${row.token} ${row.reason}`),
  ]
}

export async function finalizeRecoveredSpineCandidate({
  featureId, runDir, env, candidateSpine, candidateBindings, priorSpine,
}) {
  const state = await loadState(featureId, runDir)
  const decisionContext = await resolveDecisionContext({
    featureId, task: state.task, env, allowTaskSelfHeal: false,
  })
  if (!decisionContext.ok) return { spine: candidateSpine, failures: [decisionContext.haltText] }
  await enforceCollapseConfirmation({ spine: candidateSpine, featureId, runDir, env })
  const article = decisionContext.capabilityMatrixPaths[0]
    ? await readCapabilityMatrixArticle(decisionContext.capabilityMatrixPaths[0])
    : { readStatus: 'absent', stanzas: [], diagnostics: [] }
  if (!['ok', 'absent'].includes(article.readStatus)) {
    return { spine: candidateSpine, failures: article.diagnostics.map((row) => row.code) }
  }
  const inputs = await readSpineContractInputs({
    featureId, runDir, decision: decisionContext.decision, parityMapEntry: decisionContext.mapEntry,
    capabilityMatrixPaths: decisionContext.capabilityMatrixPaths, stanzas: article.stanzas,
    dimensions: candidateSpine.dimensions, env,
  })
  const result = finalizeSpineContract({
    candidateSpine, priorSpine: priorSpine ?? candidateSpine,
    operatorOverrides: priorSpine?.operator_overrides ?? { added: [], excluded: [] },
    decisionContext, capabilityArticle: { ...inputs.sourceInputs.capability, stanzas: article.stanzas },
    siblingManifest: inputs.sourceInputs.sibling,
    taxonomy: { ...inputs.sourceInputs.taxonomy, axisValues: inputs.taxonomyAxisValues },
    mode: Number(priorSpine?.spine_contract_version) >= 2 ? 'refine' : 'fresh',
    siblingPlansOff: siblingPlansDisabled(env),
    obligationLedger: inputs.spineEvidenceInputs.obligations.value,
    obligationBindings: candidateBindings, strictSpineEvidence: true,
  })
  const failures = state.task.spine_coverage_contract_version === 1
    ? diagnosticFailures(result.diagnostics)
    : []
  return { spine: result.spine, failures,
    siblingConsumption: result.diagnostics.siblingConsumption,
    siblingFeedback: result.diagnostics.siblingConsumption
      ? buildSiblingCitationFeedback(inputs.sourceInputs.sibling.manifest) : null }
}

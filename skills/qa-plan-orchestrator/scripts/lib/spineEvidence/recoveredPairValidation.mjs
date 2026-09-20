import { applicabilityDecisionValue, applyApplicabilityDecisionEffects } from './applicabilityDecisionEffect.mjs'
import { bindingIsValidInScopeAuthority } from './bindingPromotability.mjs'
import { validateSpineObligations } from './validateSpineObligations.mjs'
import { validateSpineShape } from '../spine/spineShapeValidator.mjs'
import { CollapseUnconfirmedError } from '../spine/collapseGate.mjs'
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'

const stable = (value) => {
  if (Array.isArray(value)) return value.map(stable)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]))
}
const same = (left, right) => JSON.stringify(stable(left)) === JSON.stringify(stable(right))

function recoveredStructureFailures(spine) {
  const failures = []
  if (!Array.isArray(spine?.dimensions)) failures.push('recovered spine dimensions must be an array')
  for (const [index, row] of (spine?.dimensions ?? []).entries()) {
    if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !Array.isArray(row.values)) {
      failures.push(`recovered spine dimension ${index} is malformed`)
    }
  }
  if (spine?.interactions !== undefined && !Array.isArray(spine.interactions)) failures.push('recovered spine interactions must be an array')
  for (const [index, row] of (Array.isArray(spine?.interactions) ? spine.interactions : []).entries()) {
    if (!row || typeof row !== 'object' || typeof row.id !== 'string') failures.push(`recovered spine interaction ${index} is malformed`)
  }
  return failures
}

export function findRecoveryGaps({ spine, ledger, bindings, coverage, decisions }) {
  const obligations = new Map((ledger?.obligations ?? []).map((row) => [row.obligation_id, row]))
  const byBinding = new Map((bindings?.bindings ?? []).map((row) => [row.obligation_id, row]))
  return (coverage?.mappings ?? []).flatMap((mapping) => {
    const decisionId = mapping.disposition === 'question' ? mapping.question_id : mapping.decision_id
    const decision = decisions?.[decisionId]
    const binding = byBinding.get(mapping.obligation_id)
    if (applicabilityDecisionValue(decision) !== 'in_scope') return []
    if (bindingIsValidInScopeAuthority(spine, binding, bindings)) return []
    return [{ obligation_id: mapping.obligation_id, decision_id: decisionId,
      decision, mapping, binding: binding ?? null, obligation: obligations.get(mapping.obligation_id) }]
  })
}

function unrelatedBindingFailures(retained, candidate, requestedIds) {
  const candidates = new Map((candidate?.bindings ?? []).map((row) => [row.obligation_id, row]))
  return (retained?.bindings ?? []).flatMap((row) => (
    requestedIds.has(row.obligation_id) || same(row, candidates.get(row.obligation_id))
      ? [] : [`unrelated binding changed or disappeared: ${row.obligation_id}`]
  ))
}

function relatedTargetIds(gaps) {
  const dimensions = new Set()
  const interactions = new Set()
  for (const gap of gaps) for (const target of gap.binding?.targets ?? []) {
    if (target.interaction_id) interactions.add(target.interaction_id)
    else if (target.dimension_id) dimensions.add(target.dimension_id)
  }
  return { dimensions, interactions }
}

function unrelatedSpineFailures(retained, candidate, gaps) {
  const related = relatedTargetIds(gaps)
  const dimensions = new Map((candidate?.dimensions ?? []).map((row) => [row.id, row]))
  const interactions = new Map((candidate?.interactions ?? []).map((row) => [row.id, row]))
  return [
    ...(retained?.dimensions ?? []).flatMap((row) => related.dimensions.has(row.id) || same(row, dimensions.get(row.id))
      ? [] : [`unrelated spine dimension changed or disappeared: ${row.id}`]),
    ...(retained?.interactions ?? []).flatMap((row) => related.interactions.has(row.id) || same(row, interactions.get(row.id))
      ? [] : [`unrelated spine interaction changed or disappeared: ${row.id}`]),
    ...(retained?.platform_matrix ?? []).flatMap((row) => (candidate?.platform_matrix ?? []).some((next) => same(row, next))
      ? [] : [`unrelated platform row changed or disappeared: ${row.token ?? 'unknown'}`]),
  ]
}

export async function validateRecoveredPair({
  candidateSpine, candidateBindings, retainedSpine, retainedBindings, context, finalizeRecoveredSpine,
}) {
  const rawShape = validateSpineShape({ ...candidateSpine, spine_contract_version: 0 })
  const authoredAccountingErrors = Number(candidateSpine?.spine_contract_version) >= 2
    ? validateSpineShape(candidateSpine).errors.filter((error) => error.includes('source_accounting'))
    : []
  const rawContract = validateSpineObligations({
    obligationLedger: context.ledger, bindings: candidateBindings, spine: candidateSpine,
  })
  let finalized = { spine: candidateSpine, failures: [] }
  if (finalizeRecoveredSpine) {
    try {
      finalized = await finalizeRecoveredSpine({ candidateSpine, candidateBindings, priorSpine: retainedSpine })
    } catch (error) {
      if (error instanceof CollapseUnconfirmedError || error?.code === 8 || error instanceof OrchestratorSpawnSignal) throw error
      finalized = { spine: candidateSpine, failures: [`recovered spine finalization failed: ${error.message}`] }
    }
  }
  const effective = applyApplicabilityDecisionEffects({
    spine: finalized.spine, bindings: candidateBindings, ledger: context.ledger,
    coverage: context.clarification_scope, decisions: context.accepted_decisions,
  })
  const remaining = findRecoveryGaps({ spine: effective.spine, bindings: effective.bindings,
    ledger: context.ledger, coverage: context.clarification_scope, decisions: context.accepted_decisions })
  const requestedIds = new Set((context.accepted_in_scope_gaps ?? []).map((row) => row.obligation_id))
  const effectiveContract = validateSpineObligations({
    obligationLedger: context.ledger, bindings: effective.bindings, spine: effective.spine,
  })
  const failures = [
    ...recoveredStructureFailures(candidateSpine),
    ...rawShape.errors,
    ...authoredAccountingErrors,
    ...(finalized.failures ?? []),
    ...rawContract.hardFailures,
    ...effectiveContract.hardFailures,
    ...remaining.map((row) => `missing or invalid recovered binding: ${row.obligation_id}`),
    ...unrelatedBindingFailures(retainedBindings, effective.bindings, requestedIds),
    ...unrelatedSpineFailures(retainedSpine, effective.spine, context.accepted_in_scope_gaps ?? []),
  ]
  return { ok: failures.length === 0, failures, ...effective,
    siblingConsumption: finalized.siblingConsumption ?? null,
    siblingFeedback: finalized.siblingFeedback ?? null }
}

import { promoteUnresolvedBinding } from './bindingPromotability.mjs'

function selectedApplicability(decision) {
  if (decision?.status !== 'accepted' || decision.implicated_property !== 'applicability' || !decision.selected_choice_id) return null
  const choice = (decision.choices ?? []).find((row) => row.choice_id === decision.selected_choice_id)
  const value = choice?.closing_value?.decision
  return ['in_scope', 'not_applicable'].includes(value) ? value : null
}

export function applicabilityDecisionValue(decision) {
  return selectedApplicability(decision)
}

export function applyApplicabilityDecisionEffects({ spine, bindings, ledger, coverage, decisions }) {
  const obligations = new Map((ledger?.obligations ?? []).map((row) => [row.obligation_id, row]))
  const byBinding = new Map((bindings?.bindings ?? []).map((row) => [row.obligation_id, row]))
  const bases = { ...(bindings?.applicability_base_bindings ?? {}) }
  let exclusions = [...(spine?.['out-of-scope'] ?? [])]
  for (const row of coverage?.mappings ?? []) {
    const decisionId = row.disposition === 'question' ? row.question_id : row.decision_id
    const decision = decisions?.[decisionId]
    const value = selectedApplicability(decision)
    const obligation = obligations.get(row.obligation_id)
    if (!value || !obligation) continue
    exclusions = exclusions.filter((entry) => entry.owner_obligation_id !== row.obligation_id)
    if (value === 'not_applicable') {
      const current = byBinding.get(row.obligation_id)
      if (current?.disposition !== 'excluded') bases[row.obligation_id] = current
      const targets = bases[row.obligation_id]?.targets ?? []
      byBinding.set(row.obligation_id, { obligation_id: row.obligation_id, disposition: 'excluded', targets,
        decision_authority: decisionId, reason: 'accepted applicability decision: not_applicable', evidence_refs: obligation.source_refs })
      exclusions.push(...targets.map((target) => ({
        id: target.interaction_id ?? `${target.dimension_id}:${target.value}`,
        reason: `excluded by accepted applicability decision ${decisionId}`,
        owner_obligation_id: row.obligation_id, decision_id: decisionId,
      })))
    } else if (bases[row.obligation_id]) {
      byBinding.set(row.obligation_id, promoteUnresolvedBinding(spine, bases[row.obligation_id]))
      delete bases[row.obligation_id]
    } else {
      const current = byBinding.get(row.obligation_id)
      if (current?.disposition === 'unresolved') byBinding.set(row.obligation_id, promoteUnresolvedBinding(spine, current))
    }
  }
  const nextSpine = exclusions.length > 0 || Object.hasOwn(spine ?? {}, 'out-of-scope')
    ? { ...spine, 'out-of-scope': exclusions }
    : spine
  const nextBindings = { ...bindings, bindings: [...byBinding.values()] }
  if (Object.keys(bases).length > 0) nextBindings.applicability_base_bindings = bases
  else delete nextBindings.applicability_base_bindings
  return { spine: nextSpine, bindings: nextBindings }
}

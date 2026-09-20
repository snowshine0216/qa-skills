import { spineValueString } from '../spine/spineValueNormalizers.mjs'

const DISPOSITIONS = new Set(['represented', 'equivalent', 'excluded', 'unresolved'])

function targetIndex(spine) {
  const values = new Map()
  for (const dimension of spine?.dimensions ?? []) {
    for (const raw of dimension.values ?? []) values.set(`${dimension.id}:${spineValueString(raw)}`, raw)
  }
  const interactions = new Set((spine?.interactions ?? []).map((row) => row.id))
  return { values, interactions }
}

function targetKey(target) {
  return target.interaction_id ? `interaction:${target.interaction_id}` : `${target.dimension_id}:${target.value}`
}

function representedFailures(binding, index, obligation) {
  if (!(binding.targets ?? []).length) return [`${binding.obligation_id}: represented binding has no targets`]
  return binding.targets.flatMap((target) => {
    if (target.interaction_id) return index.interactions.has(target.interaction_id) ? [] : [`${binding.obligation_id}: dangling interaction target ${target.interaction_id}`]
    const raw = index.values.get(targetKey(target))
    if (raw === undefined) return [`${binding.obligation_id}: dangling value target ${targetKey(target)}`]
    if (obligation?.required_client_journey?.status === 'required' && (typeof raw !== 'object' || raw === null)) {
      return [`required-client metadata lost for ${binding.obligation_id}: ${targetKey(target)}`]
    }
    return []
  })
}

function equivalentFailures(binding, byId) {
  const target = byId.get(binding.equivalent_to)
  if (!target || target.disposition !== 'represented') return [`${binding.obligation_id}: equivalence target is not represented`]
  if (!(binding.reason && (binding.evidence_refs ?? []).length)) return [`${binding.obligation_id}: equivalence lacks reason/evidence`]
  return []
}

function bindingFailures(binding, byId, index, obligation) {
  if (!DISPOSITIONS.has(binding?.disposition)) return [`${binding?.obligation_id ?? 'unknown'}: invalid binding disposition`]
  if (binding.disposition === 'represented') return representedFailures(binding, index, obligation)
  if (binding.disposition === 'equivalent') return equivalentFailures(binding, byId)
  if (binding.disposition === 'excluded' && !(binding.decision_authority && binding.reason)) return [`${binding.obligation_id}: exclusion lacks current decision authority`]
  if (binding.disposition === 'unresolved') return [`${binding.obligation_id}: unresolved obligation`]
  return []
}

export function validateSpineObligations({ obligationLedger, bindings, spine }) {
  const obligations = obligationLedger?.obligations ?? []
  const obligationIds = new Set(obligations.map((row) => row.obligation_id))
  const rows = bindings?.bindings ?? []
  const byId = new Map(rows.map((row) => [row.obligation_id, row]))
  const failures = []
  if (byId.size !== rows.length) failures.push('duplicate obligation binding id')
  for (const row of rows) if (!obligationIds.has(row.obligation_id)) failures.push(`unknown obligation binding: ${row.obligation_id}`)
  const index = targetIndex(spine)
  for (const obligation of obligations) {
    const binding = byId.get(obligation.obligation_id)
    if (!binding) { failures.push(`missing obligation binding: ${obligation.obligation_id}`); continue }
    failures.push(...bindingFailures(binding, byId, index, obligation))
  }
  const pendingClarificationIds = rows.filter((row) => {
    const obligation = obligations.find((item) => item.obligation_id === row.obligation_id)
    return row.disposition === 'unresolved' && obligation?.required_client_journey?.status === 'unresolved'
  }).map((row) => row.obligation_id)
  const pendingMessages = new Set(pendingClarificationIds.map((id) => `${id}: unresolved obligation`))
  const hardFailures = failures.filter((failure) => !pendingMessages.has(failure))
  return {
    ok: failures.length === 0, admissiblePendingClarification: hardFailures.length === 0,
    failures, hardFailures, unresolvedObligationIds: rows.filter((row) => row.disposition === 'unresolved').map((row) => row.obligation_id),
    pendingClarificationIds,
  }
}

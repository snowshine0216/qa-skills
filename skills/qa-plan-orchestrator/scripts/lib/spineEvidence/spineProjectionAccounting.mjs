import { isSpineValueEntry, spineValueString } from '../spine/spineValueNormalizers.mjs'
import { sameSet } from './spineProjectionSchema.mjs'

export const targetId = target => target.interaction_id ?? `${target.dimension_id}:${target.value}`
export const rowSourceRefs = row => row.source_bridges.flatMap(bridge => bridge.source_refs)

export function rawSpineRows(spine) {
  const values = (spine?.dimensions ?? []).flatMap(dimension => (Array.isArray(dimension.values) ? dimension.values : []).map(value => ({
    id: `${dimension.id}:${spineValueString(value)}`, valid: typeof dimension.id === 'string' && isSpineValueEntry(value), value,
    provenance: [
      ...(value?.evidence_ids ?? []).map(id => ({ kind: 'value-evidence-id', value: id })),
      ...(dimension.source ? [{ kind: 'dimension-source', value: dimension.source }] : []),
    ],
  })))
  return [...values, ...(spine?.interactions ?? []).map(row => ({ id: row.id, valid: typeof row.id === 'string', value: row,
    provenance: row.source ? [{ kind: 'interaction-source', value: row.source }] : [] }))]
}

function bindingTargets(binding, byId) {
  if (binding.disposition !== 'equivalent') return binding.targets ?? []
  const represented = byId.get(binding.equivalent_to)
  return represented?.disposition === 'represented' ? represented.targets ?? [] : []
}

export function projectionAccounting({ spine, obligationLedger, bindings, authority }) {
  const rows = bindings.execution_projection.rows
  const rawRows = rawSpineRows(spine)
  const rawById = new Map(rawRows.map(row => [row.id, row]))
  const obligations = obligationLedger?.obligations ?? []
  const byObligation = new Map(obligations.map(row => [row.obligation_id, row]))
  const byBinding = new Map((bindings.bindings ?? []).map(row => [row.obligation_id, row]))
  const failures = [...generationFailures(bindings.execution_projection, spine, obligationLedger, authority), ...sourceBindingFailures(byBinding, rawById)]
  if (rawById.size !== rawRows.length || rawRows.some(row => !row.valid)) failures.push('invalid or duplicate raw spine identity')
  if (new Set(rows.map(row => row.row_id)).size !== rows.length) failures.push('duplicate projection row')
  if (!sameSet(rows.map(row => row.row_id), rawRows.map(row => row.id))) failures.push('projection row accounting differs from raw spine IDs')
  if (byObligation.size !== obligations.length || byBinding.size !== (bindings.bindings ?? []).length) failures.push('duplicate source obligation/binding')
  if (!sameSet([...byObligation.keys()], [...byBinding.keys()])) failures.push('source obligation/binding accounting differs')
  for (const row of rows) failures.push(...sourceRowFailures(row, { rawById, byBinding, byObligation }))
  return { failures, rawById, byObligation, byBinding }
}

function generationFailures(projection, spine, ledger, authority) {
  if (!authority?.dependencyDigests || !authority.featureId) return ['projected inputs require current digest authority']
  const failures = []
  if (![projection.feature_id, spine?.feature_key, ledger?.feature_id].every(id => id === authority.featureId)) failures.push('projection feature identity mismatch')
  for (const key of ['source_manifest_sha256', 'obligations_sha256', 'spine_sha256', 'decisions_sha256']) {
    if (projection[key] !== authority.dependencyDigests[key]) failures.push(`projection generation mismatch: ${key}`)
  }
  return failures
}

function sourceRowFailures(row, { rawById, byBinding, byObligation }) {
  const failures = []
  const raw = rawById.get(row.row_id)
  const expected = [...byBinding.values()].filter(binding => bindingTargets(binding, byBinding).some(target => targetId(target) === row.row_id)).map(binding => binding.obligation_id)
  if (!sameSet(row.obligation_ids, expected)) failures.push(`${row.row_id}: source obligation target accounting mismatch`)
  if (!sameSet(row.source_bridges.map(bridge => bridge.obligation_id), row.obligation_ids)) failures.push(`${row.row_id}: source bridge accounting mismatch`)
  for (const bridge of row.source_bridges) {
    if (!sameSet(bridge.source_refs, byObligation.get(bridge.obligation_id)?.source_refs ?? [])) failures.push(`${row.row_id}: immutable source refs mismatch for ${bridge.obligation_id}`)
  }
  if (!row.obligation_ids.length && !row.spine_provenance.length) failures.push(`${row.row_id}: missing current spine provenance`)
  if (row.spine_provenance.some(ref => !(raw?.provenance ?? []).some(candidate => sameSet([ref], [candidate])))) failures.push(`${row.row_id}: unknown current spine provenance`)
  for (const id of row.obligation_ids) {
    const binding = byBinding.get(id)
    if (binding?.disposition === 'excluded' && (row.disposition !== 'excluded' || !row.decision_bridges.some(bridge => bridge.effect === 'exclude' && bridge.decision_id === binding.decision_authority && bridge.obligation_ids.includes(id)))) failures.push(`${row.row_id}: excluded binding lacks exact projected authority`)
    const obligation = byObligation.get(id)
    if (obligation?.required_client_journey?.status === 'required' && typeof raw?.value !== 'object') failures.push(`${row.row_id}: required client metadata lost`)
    if (raw?.value?.required_client_journey && obligation?.required_client_journey?.status === 'required'
      && raw.value.required_client_journey.status !== 'required') failures.push(`${row.row_id}: required client metadata downgraded`)
  }
  return failures
}


function sourceBindingFailures(byBinding, rawById) {
  return [...byBinding.values()].flatMap(binding => {
    if (!['represented', 'equivalent', 'excluded'].includes(binding.disposition)) return [`${binding.obligation_id}: unresolved/invalid projected source binding`]
    if (binding.disposition === 'equivalent') {
      const target = byBinding.get(binding.equivalent_to)
      return target?.disposition === 'represented' && binding.reason && binding.evidence_refs?.length ? [] : [`${binding.obligation_id}: source equivalence lacks represented evidence-backed target`]
    }
    if (!binding.targets?.length || binding.targets.some(target => !rawById.has(targetId(target)))) return [`${binding.obligation_id}: missing/dangling original source target`]
    return []
  })
}

import { validateClosingValue, validateOtherPayload } from '../clarification/grammars.mjs'
import { clarificationSubjectMatches } from './clarificationScope.mjs'
import { same, sameSet } from './spineProjectionSchema.mjs'
import { rowSourceRefs } from './spineProjectionAccounting.mjs'

export function currentDecisionValue(decision) {
  if (!decision || decision.status !== 'accepted' || ['unknown', 'reject_question', null, undefined].includes(decision.selected_choice_id)) return { ok: false }
  const choices = (decision.choices ?? []).filter(choice => choice.choice_id === decision.selected_choice_id)
  if (choices.length !== 1) return { ok: false }
  const other = decision.selected_choice_id === 'other'
  const value = other ? decision.other_payload : choices[0].closing_value
  const checked = other ? validateOtherPayload(decision.implicated_property, value) : validateClosingValue(decision.implicated_property, value)
  return { ok: checked.ok, value }
}

export function projectionAuthorityFailures({ rows, decisions, byObligation }) {
  if (!decisions || typeof decisions !== 'object' || Array.isArray(decisions)) return ['projected authority requires current typed decisions']
  const byRow = new Map(rows.map(row => [row.row_id, row]))
  return rows.flatMap(row => {
    const ids = row.decision_bridges.map(bridge => bridge.bridge_id)
    const failures = new Set(ids).size === ids.length ? [] : [`${row.row_id}: duplicate decision bridge`]
    return [...failures, ...row.decision_bridges.flatMap(bridge => bridgeFailures(bridge, row, { decisions, byRow, byObligation })),
      ...(row.disposition === 'excluded' && !row.decision_bridges.some(bridge => bridge.effect === 'exclude') ? [`${row.row_id}: exclusion lacks exact current decision authority`] : [])]
  })
}

function bridgeFailures(bridge, row, { decisions, byRow, byObligation }) {
  const decision = decisions[bridge.decision_id]
  const selected = currentDecisionValue(decision)
  const failures = []
  if (!selected.ok || !same(selected.value, bridge.selected_value)) failures.push('invalid current selected decision value')
  for (const key of ['question_id', 'claim_key', 'implicated_property', 'selected_choice_id']) {
    if (bridge[key] !== decision?.[key]) failures.push(`decision identity mismatch: ${key}`)
  }
  if (decision?.question_id !== bridge.decision_id) failures.push('decision key/question mismatch')
  if (!same(bridge.original_coordinates, decision?.coverage_coordinates) || !same(bridge.decision_evidence_refs, decision?.evidence_refs)) failures.push('decision original coordinate/evidence mismatch')
  if (!bridge.target_row_ids.includes(row.row_id) || bridge.target_row_ids.some(id => !byRow.has(id))) failures.push('unknown decision target row')
  const targetObligations = bridge.target_row_ids.flatMap(id => byRow.get(id)?.obligation_ids ?? [])
  if (bridge.obligation_ids.some(id => !targetObligations.includes(id) || !byObligation.has(id))) failures.push('decision obligation bridge mismatch')
  const expectedRefs = bridge.obligation_ids.flatMap(id => byObligation.get(id)?.source_refs ?? [])
  if (!sameSet(bridge.source_refs, [...new Map(expectedRefs.map(ref => [JSON.stringify(ref), ref])).values()])) failures.push('decision immutable source bridge mismatch')
  if (!bridge.subject.coordinates.every(coordinate => (decision?.coverage_coordinates ?? []).some(original => original.token === coordinate.token && original.mode === coordinate.mode))) failures.push('decision subject coordinate outside current scope')
  if (bridge.effect === 'exclude' && !(decision?.implicated_property === 'applicability' && selected.value?.decision === 'not_applicable')
    && decision?.selected_choice_id !== 'other') failures.push('decision does not authorize exclusion')
  return failures.map(failure => `${row.row_id} bridge ${bridge.bridge_id}: ${failure}`)
}

export function legacyExclusionFailures({ spine, obligationLedger, bindings, decisions = {} }) {
  const obligations = new Map((obligationLedger?.obligations ?? []).map(row => [row.obligation_id, row]))
  const excluded = (bindings?.bindings ?? []).filter(row => row.disposition === 'excluded')
  const validIds = new Set()
  const failures = excluded.flatMap(binding => {
    const decision = decisions?.[binding.decision_authority]
    const value = currentDecisionValue(decision)
    const valid = value.ok && decision?.question_id === binding.decision_authority
      && decision.implicated_property === 'applicability' && value.value?.decision === 'not_applicable'
      && clarificationSubjectMatches(decision, obligations.get(binding.obligation_id) ?? {})
    if (valid) for (const target of binding.targets ?? []) validIds.add(target.interaction_id ?? `${target.dimension_id}:${target.value}`)
    return valid ? [] : [`${binding.obligation_id}: legacy exclusion lacks current exact decision authority`]
  })
  for (const row of spine?.['out-of-scope'] ?? []) {
    if (row.id && !validIds.has(row.id)) failures.push(`${row.id}: legacy spine exclusion lacks current exact decision authority`)
  }
  return failures
}

export function equivalenceProvenanceFailures(row, target) {
  const evidence = row.equivalence_evidence_refs
  const owner = rowSourceRefs(row)
  const represented = target ? rowSourceRefs(target) : []
  return owner.some(ref => evidence.some(item => same(item, ref))) && represented.some(ref => evidence.some(item => same(item, ref)))
    && evidence.every(ref => [...owner, ...represented].some(item => same(item, ref)))
    ? [] : [`${row.row_id}: equivalence lacks source provenance for both ends`]
}

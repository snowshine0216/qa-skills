import { validateSupportingEvidenceRows } from './spineSupportingEvidence.mjs'
import { targetId } from './spineProjectionAccounting.mjs'
import { projectedContractLanguageFailures } from '../spine/spineValueProductLanguage.mjs'
import { equivalenceProvenanceFailures } from './spineProjectionAuthority.mjs'
import { projectionCoordinates } from './spineProjectionCoordinates.mjs'
import { projectionAuthorityFailures } from './spineProjectionAuthority.mjs'
import { projectionAccounting } from './spineProjectionAccounting.mjs'
import { projectionShapeFailures } from './spineProjectionSchema.mjs'
// Pure checked executable view; raw spine identity remains the map key.
export function compileSpineExecutionProjection(input) {
  const { bindings } = input
  const projection = bindings?.execution_projection
  if (!bindings || !Object.hasOwn(bindings, 'execution_projection')) return { ok: true, failures: [], mode: 'legacy' }
  const failures = projectionShapeFailures(projection)
  if (failures.length) return { ok: false, failures, mode: 'projected' }
  const accounting = projectionAccounting(input)
  if (accounting.failures.length) return { ok: false, failures: accounting.failures, mode: 'projected' }
  const rows = projection.rows
  const supporting = validateSupportingEvidenceRows({ rows, byObligation: accounting.byObligation, rawById: accounting.rawById, decisions: input.decisions })
  if (!supporting.ok) return { ok: false, failures: supporting.failures, mode: 'projected' }
  const authorityFailures = projectionAuthorityFailures({ rows, decisions: input.decisions, byObligation: accounting.byObligation })
  if (authorityFailures.length) return { ok: false, failures: authorityFailures, mode: 'projected' }
  const coordinates = new Map(rows.map(row => [row.row_id, projectionCoordinates(row, { spine: input.spine, raw: accounting.rawById.get(row.row_id), byObligation: accounting.byObligation })]))
  const coordinateFailures = [...coordinates.values()].flatMap(result => result.failures)
  if (coordinateFailures.length) return { ok: false, failures: coordinateFailures, mode: 'projected' }
  const semanticFailures = rows.flatMap(row => contractFailures(row, rows, coordinates, input.spine))
  if (semanticFailures.length) return { ok: false, failures: semanticFailures, mode: 'projected' }
  return {
    ok: true, failures: [], mode: 'projected', rows: structuredClone(rows),
    plannedChecksByRowId: supporting.plannedChecksByRowId, supportingContextByRowId: supporting.supportingContextByRowId,
    contractsByRowId: new Map(rows.filter(row => row.contract).map(row => [row.row_id, structuredClone(row.contract)])),
    dispositionsByRowId: new Map(rows.map(row => [row.row_id, row.disposition])),
    requiredCoordinatesByRowId: new Map(rows.map(row => [row.row_id, structuredClone(coordinates.get(row.row_id).retained)])),
    alternativeCoordinateGroupsByRowId: new Map(rows.map(row => [row.row_id, structuredClone(coordinates.get(row.row_id).alternatives)])), effectiveObligationRows: [...accounting.byObligation.values()].map(obligation => {
      const binding = accounting.byBinding.get(obligation.obligation_id)
      const represented = binding?.disposition === 'equivalent' ? accounting.byBinding.get(binding.equivalent_to) : binding
      return { id: obligation.obligation_id, source_refs: structuredClone(obligation.source_refs), required_client_journey: structuredClone(obligation.required_client_journey), row_ids: (represented?.targets ?? []).map(targetId) }
    }),
  }
}


function contractFailures(row, rows, coordinates, spine) {
  if (row.disposition === 'executable') return [
    ...projectedContractLanguageFailures(row.contract),
    ...row.contract.witnesses.flatMap(witness => witnessFailures(witness, spine)),
    ...(new Set(row.contract.witnesses.map(witness => witness.witness_id)).size === row.contract.witnesses.length ? [] : ['duplicate witness ID']),
  ].map(failure => `${row.row_id}: ${failure}`)
  if (row.disposition === 'equivalent') {
    const target = rows.find(item => item.row_id === row.equivalent_to)
    if (!target || target.row_id === row.row_id || target.disposition !== 'executable') return [`${row.row_id}: equivalence needs a direct executable target`]
    return equivalenceProvenanceFailures(row, target)
  }
  if (row.disposition !== 'unresolved-technical') return []
  const required = coordinates.get(row.row_id).retained
  const targets = row.ui_witness_row_ids.map(id => rows.find(item => item.row_id === id))
  const direct = targets.every(target => target && target.row_id !== row.row_id && target.disposition === 'executable')
  const justified = (spine.unconfirmed ?? []).some(item => item.id === row.row_id && item.reason)
  return [...(!direct ? [`${row.row_id}: technical UI link needs direct executable targets`] : []),
    ...(required.length && !targets.length ? [`${row.row_id}: technical uncertainty cannot waive required UI journey`] : []),
    ...(!required.length && !targets.length && !justified ? [`${row.row_id}: technical uncertainty lacks original justification`] : [])]
}

function witnessFailures(witness, spine) {
  const oracle = witness.oracle
  const failures = []
  if (witness.transition.subject !== oracle.subject || !oracle.text.includes(oracle.subject) || !oracle.text.includes(oracle.expected)) failures.push('typed oracle subject/expected mismatch')
  if (!witness.coordinates.every(coordinate => (spine.platform_matrix ?? []).some(entry => entry.token === coordinate.token && entry.modes.includes(coordinate.mode)))) failures.push('off-menu witness coordinate')
  if (oracle.kind === 'persistence' && oracle.across === 'save-and-reopen') {
    const actions = witness.action_fragments.join(' ')
    if (!/\bsave\b/i.test(actions) || !/\breopen\b/i.test(actions) || actions.search(/\bsave\b/i) > actions.search(/\breopen\b/i)) failures.push('save-and-reopen lacks ordered boundary actions')
  }
  if (oracle.kind === 'source_independence' && !oracle.text.includes(oracle.comparison_target)) failures.push('source-independence comparison target missing')
  return failures
}

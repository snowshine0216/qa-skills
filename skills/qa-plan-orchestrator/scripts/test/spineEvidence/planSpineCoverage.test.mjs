import { it, expect } from 'vitest'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'
import { projectionFixture } from './fixtures/projectionFixture.mjs'

it('proves UI actions and oracle for the unchanged implementation-origin raw row', () => {
  const input = projectionFixture()
  expect(validatePlanSpineCoverage(input)).toMatchObject({ status: 'pass', failures: [], rows: [{ id: 'o-copy', status: 'pass' }] })
})
it.each([
  ['unknown row', x => { x.mapping.unknown = 'Copy remains private' }],
  ['empty titles', x => { x.mapping[x.rowId] = [] }],
  ['duplicate title', x => { x.mapping[x.rowId] = ['Copy remains private', 'Copy remains private'] }],
  ['blank title', x => { x.mapping[x.rowId] = [' '] }],
  ['nested titles', x => { x.mapping[x.rowId] = [['Copy remains private']] }],
  ['title only', x => { x.planText = x.planText.replace('Select Replace Report Filter with a copy of this filter.', 'Open the report.') }],
  ['evidence subtree', x => { x.planText = x.planText.replace('            - Select', '            - Evidence:\n                - Select').replace('                - The report', '                    - The report') }],
  ['ambiguous title', x => { x.planText += x.planText }],
])('rejects projected mapping/proof gaps: %s', (_, change) => {
  const input = projectionFixture(); change(input)
  expect(validatePlanSpineCoverage(input).status).toBe('fail')
})
it('accepts singleton array with identical proof to a title string', () => {
  const input = projectionFixture()
  input.mapping[input.rowId] = ['Copy remains private']
  expect(validatePlanSpineCoverage(input).status).toBe('pass')
})

function technicalPacket() {
  const x = projectionFixture()
  const owner = structuredClone(x.row)
  const ref = { ...x.obligationLedger.obligations[0].source_refs[0], quote: 'The replacement verb remains unresolved while the UI copy is required.' }
  const obligation = { ...structuredClone(x.obligationLedger.obligations[0]), obligation_id: 'o-transport', source_refs: [ref] }
  x.obligationLedger.obligations.push(obligation)
  x.spine.dimensions.push({ id: 'transport', source: 'fixture#transport', values: [{ value: 'Replacement verb remains unresolved', required_client_journey: obligation.required_client_journey }] })
  const id = 'transport:Replacement verb remains unresolved'
  x.bindings.bindings.push({ obligation_id: 'o-transport', disposition: 'represented', targets: [{ dimension_id: 'transport', value: 'Replacement verb remains unresolved' }] })
  Object.assign(owner, { row_id: id, obligation_ids: ['o-transport'], source_bridges: [{ obligation_id: 'o-transport', source_refs: [ref], supports: ['technical-uncertainty'] }], disposition: 'unresolved-technical', reason: 'Transport remains unresolved.', technical_topics: [{ kind: 'transport', statement: 'The request verb remains unresolved.', source_refs: [ref] }], ui_witness_row_ids: [x.rowId] })
  owner.coordinate_requirements[0].origin.obligation_id = 'o-transport'; owner.coordinate_requirements[0].source_refs = [ref]
  delete owner.contract
  x.bindings.execution_projection.rows.push(owner)
  return { ...x, owner }
}
it('retains technical uncertainty while requiring its owner UI journey to be actually proved', () => {
  const x = technicalPacket()
  const proof = validatePlanSpineCoverage(x)
  expect(proof.status).toBe('pass')
  expect(proof.rows.find(row => row.id === 'o-transport')).toMatchObject({ status: 'pass', technical_contract: 'unresolved', client_journey: 'proved' })
  x.planText = x.planText.replace('editable private copy.', 'a reference.')
  expect(validatePlanSpineCoverage(x).rows.every(row => row.status === 'fail')).toBe(true)
})
it('requires every original source target instead of accepting one passing mapped target', () => {
  const x = projectionFixture(); const second = structuredClone(x.row)
  second.row_id = 'copy:Another required target'
  x.spine.dimensions[0].values.push({ value: 'Another required target', required_client_journey: x.obligationLedger.obligations[0].required_client_journey })
  x.bindings.bindings[0].targets.push({ dimension_id: 'copy', value: 'Another required target' })
  x.bindings.execution_projection.rows.push(second)
  expect(validatePlanSpineCoverage(x).rows[0].status).toBe('fail')
  x.mapping[second.row_id] = 'Copy remains private'
  expect(validatePlanSpineCoverage(x).status).toBe('pass')
})
it('equivalence reuses actual direct target proof without adding a disposed mapping', () => {
  const x = technicalPacket()
  delete x.owner.technical_topics; delete x.owner.ui_witness_row_ids
  Object.assign(x.owner, { disposition: 'equivalent', equivalent_to: x.rowId, equivalence_evidence_refs: [...x.owner.source_bridges[0].source_refs, ...x.row.source_bridges[0].source_refs] })
  expect(validatePlanSpineCoverage(x).status).toBe('pass')
  x.mapping[x.owner.row_id] = 'Copy remains private'
  expect(validatePlanSpineCoverage(x).status).toBe('fail')
})

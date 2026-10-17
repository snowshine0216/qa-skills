import { describe, it, expect } from 'vitest'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'
import { projectionFixture, deepFreeze } from './fixtures/projectionFixture.mjs'

describe('checked source-to-execution projection', () => {
  it('keeps raw identity while compiling a reviewed product contract without mutating inputs', () => {
    const input = deepFreeze(projectionFixture())
    const checked = compileSpineExecutionProjection(input)
    expect(checked).toMatchObject({ ok: true, mode: 'projected', failures: [] })
    expect([...checked.contractsByRowId.keys()]).toEqual([input.rowId])
    expect(checked.contractsByRowId.get(input.rowId).product_label).toBe('Private report filter copy')
    expect(checked.requiredCoordinatesByRowId.get(input.rowId)).toEqual([{ token: 'Library-Report', mode: 'authoring' }])
  })
})

it.each([
  ['unknown field', x => { x.bindings.execution_projection.extra = true }],
  ['null projection', x => { x.bindings.execution_projection = null }],
  ['unknown disposition', x => { x.row.disposition = 'skip' }],
  ['empty witnesses', x => { x.row.contract.witnesses = [] }],
  ['unknown oracle', x => { x.row.contract.witnesses[0].oracle.kind = 'request' }],
  ['persistence without boundary', x => { x.row.contract.witnesses[0].oracle.kind = 'persistence' }],
  ['conflicting disposition fields', x => { x.row.equivalent_to = x.rowId }],
])('rejects present malformed projection: %s', (_, change) => {
  const input = projectionFixture(); change(input)
  expect(compileSpineExecutionProjection(input).ok).toBe(false)
})

it.each([
  ['missing row', x => { x.bindings.execution_projection.rows = [] }],
  ['duplicate row', x => { x.bindings.execution_projection.rows.push(structuredClone(x.row)) }],
  ['unknown raw identity', x => { x.row.row_id = 'copy:renamed' }],
  ['lost obligation', x => { x.row.obligation_ids = []; x.row.source_bridges = [] }],
  ['changed source hash', x => { x.row.source_bridges[0].source_refs[0].sha256 = '5'.repeat(64) }],
  ['changed root generation', x => { x.bindings.execution_projection.spine_sha256 = '6'.repeat(64) }],
  ['missing authority', x => { delete x.authority }],
  ['unknown provenance', x => { x.row.spine_provenance = [{ kind: 'dimension-source', value: 'invented' }] }],
])('rejects invalid source accounting: %s', (_, change) => {
  const input = projectionFixture(); change(input)
  expect(compileSpineExecutionProjection(input).ok).toBe(false)
})

it.each([
  ['implementation product language', x => { x.row.contract.product_label = 'Call service.copyFilter now' }],
  ['generic expected result', x => { const o = x.row.contract.witnesses[0].oracle; o.expected = 'success'; o.text = 'report filter success' }],
  ['inconsistent oracle subject', x => { x.row.contract.witnesses[0].oracle.subject = 'source filter' }],
  ['missing declared expected state', x => { x.row.contract.witnesses[0].oracle.text = 'The report filter opens.' }],
  ['unproved technical owner', x => { delete x.row.contract; Object.assign(x.row, { disposition: 'unresolved-technical', reason: 'Transport is unresolved.', technical_topics: [{ kind: 'transport', statement: 'POST or PUT remains unresolved.', source_refs: x.obligationLedger.obligations[0].source_refs }], ui_witness_row_ids: [] }) }],
  ['self equivalence', x => { delete x.row.contract; Object.assign(x.row, { disposition: 'equivalent', reason: 'Same behavior', equivalent_to: x.rowId, equivalence_evidence_refs: x.obligationLedger.obligations[0].source_refs }) }],
])('rejects unsupported executable meaning: %s', (_, change) => {
  const input = projectionFixture(); change(input)
  expect(compileSpineExecutionProjection(input).ok).toBe(false)
})

it('does not let an excluded source binding evade projection authority by claiming an executable row', () => {
  const input = projectionFixture()
  Object.assign(input.bindings.bindings[0], { disposition: 'excluded', decision_authority: 'unknown', reason: 'Claimed exclusion' })
  expect(compileSpineExecutionProjection(input).ok).toBe(false)
})

it('a present undefined projection is malformed rather than a legacy fallback', () => {
  const x = projectionFixture(); x.bindings.execution_projection = undefined
  expect(compileSpineExecutionProjection(x)).toMatchObject({ ok: false, mode: 'projected' })
})

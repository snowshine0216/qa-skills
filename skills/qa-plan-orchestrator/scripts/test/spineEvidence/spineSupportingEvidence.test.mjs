import { it, expect } from 'vitest'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'
import { supportingFixture, plannedFixture } from './fixtures/projectionFixture.mjs'

it('retains already-not-required harness context without executable coverage claims', () => {
  const x = supportingFixture()
  expect(compileSpineExecutionProjection(x).ok).toBe(true)
  const proof = validatePlanSpineCoverage(x)
  expect(proof.status).toBe('pass')
  expect(proof.rows[0]).toMatchObject({ context_coverage: 'retained', client_journey: 'not_required', product_proof: 'not_claimed', runtime_execution: 'not_claimed' })
})
it.each([
  ['required owner', x => { x.obligationLedger.obligations[0].required_client_journey.status = 'required' }],
  ['nonempty surfaces', x => { x.obligationLedger.obligations[0].required_client_journey.surfaces = ['Library-Report/authoring'] }],
  ['missing status', x => { delete x.obligationLedger.obligations[0].required_client_journey.status }],
  ['false source role', x => { x.row.source_bridges[0].supports.push('oracle') }],
  ['UI contract', x => { x.row.contract = {} }],
  ['decision authority', x => { x.row.decision_bridges = [{}] }],
])('context cannot waive source obligations: %s', (_, change) => {
  const x = supportingFixture(); change(x)
  expect(compileSpineExecutionProjection(x).ok).toBe(false)
})
it('checks typed protocol declarations without replacing required UI proof', () => {
  expect(compileSpineExecutionProjection(plannedFixture()).ok).toBe(true)
})

it.each([
  ['executed status', x => { x.check.status = 'executed' }],
  ['unknown source', x => { x.check.source_refs[0].sha256 = '9'.repeat(64) }],
  ['unknown trigger', x => { x.check.trigger_witness_ids = ['unknown'] }],
  ['network invocation', x => { x.check.assertions = [{ kind: 'invocation', target: 'servicePipeline', expectation: 'called' }] }],
  ['missing all-of check', x => { delete x.row.planned_technical_checks }],
  ['unknown operator', x => { x.check.assertions = [{ kind: 'field', location: 'request-body', path: 'name', expectation: { op: 'guess', value: 'copy' } }] }],
])('rejects unsupported planned coverage: %s', (_, change) => {
  const x = plannedFixture(); change(x)
  expect(compileSpineExecutionProjection(x).ok).toBe(false)
})
it('permits source-reviewed typed empty literals, false, zero and null without turning them into prose placeholders', () => {
  for (const value of ['', false, 0, null, {}]) {
    const x = plannedFixture()
    x.check.assertions = [{ kind: 'field', location: 'response-body', path: 'id', expectation: { op: 'equals', value } }]
    expect(compileSpineExecutionProjection(x).ok).toBe(true)
  }
})

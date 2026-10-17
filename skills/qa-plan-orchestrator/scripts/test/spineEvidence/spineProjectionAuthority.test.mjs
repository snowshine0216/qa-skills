import { it, expect } from 'vitest'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'
import { excludedFixture } from './fixtures/projectionFixture.mjs'

it('accepts an exact scoped exclusion with originally empty decision evidence', () => {
  expect(compileSpineExecutionProjection(excludedFixture()).ok).toBe(true)
})
it.each([
  ['unknown decision', x => { x.decisions = {} }],
  ['vacated decision', x => { x.decisions['d-exclude'].status = 'vacated' }],
  ['stale selection', x => { x.decisions['d-exclude'].selected_choice_id = 'unknown' }],
  ['wrong claim', x => { x.row.decision_bridges[0].claim_key = 'different' }],
  ['invented evidence', x => { x.row.decision_bridges[0].decision_evidence_refs = [{ quote: 'invented' }] }],
  ['wrong subject coordinate', x => { x.row.decision_bridges[0].subject.coordinates[0].mode = 'consumption' }],
  ['reason only', x => { x.row.decision_bridges = []; x.row.coordinate_exclusions = [] }],
])('rejects unsafe exclusion: %s', (_, change) => {
  const x = excludedFixture(); change(x)
  expect(compileSpineExecutionProjection(x).ok).toBe(false)
})

it('binds accepted Other to its exact original payload and never infers exclusion from arbitrary choice text', () => {
  const x = excludedFixture()
  const decision = x.decisions['d-exclude']; const bridge = x.row.decision_bridges[0]
  Object.assign(decision, { implicated_property: 'observable_oracle', selected_choice_id: 'other', other_payload: 'not in scope', choices: [{ choice_id: 'other', closing_value: null }] })
  Object.assign(bridge, { implicated_property: 'observable_oracle', selected_choice_id: 'other', selected_value: 'not in scope' })
  expect(compileSpineExecutionProjection(x).ok).toBe(true)
  decision.other_payload = 'a different answer'
  expect(compileSpineExecutionProjection(x).ok).toBe(false)
})
it('requires the exact old source-obligation subject for legacy exclusions', async () => {
  const { legacyExclusionFailures } = await import('../../lib/spineEvidence/spineProjectionAuthority.mjs')
  const x = excludedFixture(); delete x.bindings.execution_projection
  const binding = x.bindings.bindings[0]
  Object.assign(binding, { disposition: 'excluded', decision_authority: 'd-exclude', reason: 'Accepted scoped exclusion.' })
  const obligation = x.obligationLedger.obligations[0]
  Object.assign(x.decisions['d-exclude'], { spine_obligation_id: obligation.obligation_id, spine_source_refs: obligation.source_refs,
    evidence_refs: obligation.source_refs, required_client_journey: obligation.required_client_journey,
    coverage_coordinates: [{ kind: 'platform', token: 'Library-Report', mode: 'authoring' }, { kind: 'spine_pending', obligation_id: obligation.obligation_id }] })
  expect(legacyExclusionFailures(x)).toEqual([])
  x.decisions['d-exclude'].spine_obligation_id = 'other'
  expect(legacyExclusionFailures(x).length).toBeGreaterThan(0)
})

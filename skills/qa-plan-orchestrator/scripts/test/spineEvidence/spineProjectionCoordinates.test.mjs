import { it, expect } from 'vitest'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'
import { projectionFixture, excludedFixture } from './fixtures/projectionFixture.mjs'

it.each([
  ['dropped source journey', x => { x.row.coordinate_requirements = []; x.row.required_coordinates = [] }],
  ['invented raw coordinate', x => { x.row.coordinate_requirements[0].raw_coordinate = 'Library-Report/consumption' }],
  ['off menu executable mode', x => { x.row.coordinate_requirements[0].target_coordinates[0].mode = 'consumption' }],
  ['caller-authored required union', x => { x.row.required_coordinates = [] }],
  ['reclassified source leg', x => { const r = x.row.coordinate_requirements[0]; r.requirement = 'alternative'; r.alternative_group = 'evade' }],
])('rejects coordinate weakening: %s', (_, change) => {
  const x = projectionFixture(); change(x)
  expect(compileSpineExecutionProjection(x).ok).toBe(false)
})
it('preserves the audited coordinate while removing only a valid excluded leg', () => {
  const x = excludedFixture(); const checked = compileSpineExecutionProjection(x)
  expect(checked.ok).toBe(true)
  expect(checked.requiredCoordinatesByRowId.get(x.rowId)).toEqual([])
  expect(x.row.required_coordinates).toHaveLength(1)
})

it('excludes all Workstation execution through an explicit bridge while retaining the mixed Library obligation', () => {
  const input = excludedFixture()
  const executable = projectionFixture().row.contract
  input.row.disposition = 'executable'; delete input.row.reason; input.row.contract = executable
  const workstation = { token: 'Workstation-Report', mode: 'authoring' }
  input.spine.platform_matrix.push({ token: 'Workstation-Report', modes: ['authoring'] })
  input.obligationLedger.obligations[0].required_client_journey.surfaces.push('Workstation-Report/embedding')
  input.row.coordinate_requirements.push({ ...structuredClone(input.row.coordinate_requirements[0]), requirement_id: 'copy-workstation', raw_coordinate: 'Workstation-Report/embedding', target_coordinates: [workstation], rationale: 'Explicit approved all-Workstation exclusion also covers this historical embedding leg.' })
  input.row.required_coordinates.push(workstation)
  const bridge = input.row.decision_bridges[0]
  input.decisions['d-exclude'].coverage_coordinates = [{ kind: 'platform', ...workstation }]
  bridge.original_coordinates = structuredClone(input.decisions['d-exclude'].coverage_coordinates)
  bridge.subject.coordinates = [workstation]
  input.row.coordinate_exclusions = [{ requirement_id: 'copy-workstation', coordinates: [workstation], decision_bridge_ids: ['bridge-copy'], reason: 'All Workstation execution is excluded.' }]
  const checked = compileSpineExecutionProjection(input)
  expect(checked.ok).toBe(true)
  expect(checked.requiredCoordinatesByRowId.get(input.rowId)).toEqual([{ token: 'Library-Report', mode: 'authoring' }])
})

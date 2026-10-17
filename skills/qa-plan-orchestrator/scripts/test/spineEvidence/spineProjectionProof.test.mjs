import { it, expect } from 'vitest'
import { proveProjectedSpineRow } from '../../lib/spineEvidence/spineProjectionProof.mjs'
import { projectionFixture, coordinate } from './fixtures/projectionFixture.mjs'

const scenario = () => ({ title: 'Copy remains private', matrix: [{ surface: coordinate.token, mode: coordinate.mode }], steps: [{ action: 'Select Replace Report Filter with a copy of this filter.', expected: 'The report filter is an editable private copy.' }] })
it('proves exact action and typed oracle fields on the required coordinate', () => {
  expect(proveProjectedSpineRow({ row: projectionFixture().row, mappedScenarios: [scenario()], requiredCoordinates: [coordinate] }).ok).toBe(true)
})
it.each([
  ['title only', x => { x.title = x.steps[0].action; x.steps[0].action = 'Open the report.' }],
  ['Iterates only', x => { x.iterates = [{ dimension: 'copy', values: [x.steps[0].action] }]; x.steps = [] }],
  ['wrong result', x => { x.steps[0].expected = 'The source changes.' }],
  ['wrong coordinate', x => { x.matrix[0].mode = 'consumption' }],
  ['evidence echo', x => { x.steps[0].action = 'Evidence: ' + x.steps[0].action }],
])('rejects non-executable witnesses: %s', (_, change) => {
  const value = scenario(); change(value)
  expect(proveProjectedSpineRow({ row: projectionFixture().row, mappedScenarios: [value], requiredCoordinates: [coordinate] }).ok).toBe(false)
})
it('requires every declared witness and ordered action before result', () => {
  const contract = projectionFixture().row.contract
  contract.witnesses.push({ ...structuredClone(contract.witnesses[0]), witness_id: 'save', action_fragments: ['Save the report.', 'Reopen the report.'] })
  expect(proveProjectedSpineRow({ row: { contract }, mappedScenarios: [scenario()], requiredCoordinates: [coordinate] }).ok).toBe(false)
})

it('requires complete witnesses in separate targets and every target to contribute', () => {
  const row = projectionFixture().row
  row.contract.witnesses.push({ ...structuredClone(row.contract.witnesses[0]), witness_id: 'save', action_fragments: ['Save the report.'], oracle: { kind: 'persistence', subject: 'report filter', expected: 'retains the private copy', text: 'The report filter retains the private copy.', across: 'reload' } })
  const copy = scenario()
  const save = { ...scenario(), title: 'Saved private copy', steps: [{ action: 'Save the report.', expected: 'The report filter retains the private copy.' }] }
  const proof = proveProjectedSpineRow({ row, mappedScenarios: [copy, save], requiredCoordinates: [coordinate] })
  expect(proof.ok).toBe(true)
  expect(proof.usedScenarioTitles).toEqual(['Copy remains private', 'Saved private copy'])
  expect(proof.witnessAssignments.map(item => item.scenario_title)).toEqual(['Copy remains private', 'Saved private copy'])
  expect(proveProjectedSpineRow({ row, mappedScenarios: [copy], requiredCoordinates: [coordinate] }).ok).toBe(false)
  expect(proveProjectedSpineRow({ row, mappedScenarios: [copy, save, { ...scenario(), title: 'Irrelevant', steps: [] }], requiredCoordinates: [coordinate] }).unusedScenarioTitles).toEqual(['Irrelevant'])
})
it('never joins an action from one target with an expected oracle from another', () => {
  const left = scenario(); left.steps[0].expected = 'Another result.'
  const right = scenario(); right.title = 'Oracle only'; right.steps[0].action = 'Open the report.'
  expect(proveProjectedSpineRow({ row: projectionFixture().row, mappedScenarios: [left, right], requiredCoordinates: [coordinate] }).ok).toBe(false)
})

it('does not accept implementation wording surrounding an otherwise valid UI witness', () => {
  const value = scenario()
  value.steps[0].action = 'Call service.copyFilter and then ' + value.steps[0].action
  expect(proveProjectedSpineRow({ row: projectionFixture().row, mappedScenarios: [value], requiredCoordinates: [coordinate] }).ok).toBe(false)
})

import { excludedFixture } from './fixtures/projectionFixture.mjs'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'

function partiallyExcludedPacket() {
  const input = excludedFixture(), retained = { token: 'Library-Report', mode: 'consumption' }
  input.spine.platform_matrix[0].modes.push('consumption')
  input.obligationLedger.obligations[0].required_client_journey.surfaces.push('Library-Report/consumption')
  input.row.required_coordinates.push(retained)
  input.row.coordinate_requirements.push({ ...structuredClone(input.row.coordinate_requirements[0]), requirement_id: 'copy-consumption', raw_coordinate: 'Library-Report/consumption', target_coordinates: [retained] })
  input.row.disposition = 'executable'; delete input.row.reason
  input.row.contract = projectionFixture().row.contract
  input.row.contract.witnesses[0].coordinates = [retained]
  input.planText = input.planText.replace('Library-Report/authoring', 'Library-Report/consumption')
  const other = projectionFixture()
  other.row.row_id = 'other:Independent authoring behavior'
  other.row.obligation_ids = ['o-other']
  other.row.source_bridges[0].obligation_id = 'o-other'
  other.row.coordinate_requirements[0].requirement_id = 'other-authoring'
  other.row.coordinate_requirements[0].origin.obligation_id = 'o-other'
  other.obligationLedger.obligations[0].obligation_id = 'o-other'
  input.obligationLedger.obligations.push(other.obligationLedger.obligations[0])
  input.spine.dimensions.push({ id: 'other', source: 'fixture#line:1', values: [{ value: 'Independent authoring behavior', required_client_journey: other.obligationLedger.obligations[0].required_client_journey }] })
  input.bindings.bindings.push({ obligation_id: 'o-other', disposition: 'represented', targets: [{ dimension_id: 'other', value: 'Independent authoring behavior' }] })
  input.bindings.execution_projection.rows.push(other.row)
  input.mapping[other.row.row_id] = 'Independent authoring still runs'
  input.planText += '        - <P1> Independent authoring still runs\n            - Applies to: Library-Report/authoring\n            - Select Replace Report Filter with a copy of this filter.\n                - The report filter is an editable private copy.\n'
  return input
}

it('rejects extra declared execution coordinates excluded for the mapped row and exact mode', () => {
  const input = partiallyExcludedPacket()
  expect(validatePlanSpineCoverage(input).status).toBe('pass')
  const planText = input.planText.replace('Applies to: Library-Report/consumption', 'Applies to: Library-Report/consumption; Library-Report/authoring')
  const proof = validatePlanSpineCoverage({ ...input, planText })
  expect(proof.status).toBe('fail')
  expect(proof.failures.join('; ')).toMatch(/excluded.*Library-Report\/authoring/)
})

it('permits another mode and independent row on the same client, plus inert OOS/source history', () => {
  const input = partiallyExcludedPacket()
  input.planText += '            - Note: Library-Report/authoring is source history for the consumption-only row.\n\n- Out of Scope / Assumptions\n    - Source history\n        - <P1> Excluded authoring history\n            - Applies to: Library-Report/authoring\n            - Source: Historical authoring is not executed.\n'
  const proof = validatePlanSpineCoverage(input)
  expect(proof.status).toBe('pass')
  expect(proof.rowProofs.get(input.rowId).witnessAssignments[0].coordinates).toEqual([{ token: 'Library-Report', mode: 'consumption' }])
  expect(proof.rowProofs.get('other:Independent authoring behavior').ok).toBe(true)
})

it('checks every mapped target without letting an allowed target rescue forbidden extra execution', () => {
  const input = partiallyExcludedPacket()
  input.mapping[input.rowId] = ['Copy remains private', 'Second retained consumption copy']
  input.planText += '        - <P1> Second retained consumption copy\n            - Applies to: Library-Report/consumption\n            - Select Replace Report Filter with a copy of this filter.\n                - The report filter is an editable private copy.\n'
  expect(validatePlanSpineCoverage(input).status).toBe('pass')
  const index = input.planText.indexOf('Second retained consumption copy')
  const planText = input.planText.slice(0, index) + input.planText.slice(index).replace('Applies to: Library-Report/consumption', 'Applies to: Library-Report/consumption; Library-Report/authoring')
  expect(validatePlanSpineCoverage({ ...input, planText }).status).toBe('fail')
})

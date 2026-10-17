import { expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retainedCoordinateFixture, excludeRetainedCoordinate } from './fixtures/retainedCoordinateRequirements.mjs'
import { coordinate, writeProjectionPacket } from './fixtures/projectionFixture.mjs'
import { loadVerifiedSpineProjectionInputs } from '../../lib/spineEvidence/spineProjectionIo.mjs'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'
import { proveProjectedSpineRow } from '../../lib/spineEvidence/spineProjectionProof.mjs'

it.each(['required', 'alternative'])('transforms %s exclusions without mutating caller bytes, data or internal aliases', kind => {
  const input = retainedCoordinateFixture(kind)
  const before = structuredClone(input), bytes = JSON.stringify(input)
  const result = excludeRetainedCoordinate(input)
  expect(input).toEqual(before)
  expect(JSON.stringify(input)).toBe(bytes)
  expect(result).not.toBe(input)
  expect(result.row).not.toBe(input.row)
  expect(input.row).toBe(input.bindings.execution_projection.rows[0])
  expect(result.row).toBe(result.bindings.execution_projection.rows[0])
  expect(input.row.coordinate_exclusions).toHaveLength(1)
  expect(result.row.coordinate_exclusions).toHaveLength(2)
  expect(result.row.coordinate_exclusions.at(-1).requirement_id).toBe('independent-authoring')
  const independent = input.row.coordinate_requirements.at(-1).origin.obligation_id
  if (kind === 'required') {
    expect(input.row.decision_bridges[0].obligation_ids).not.toContain(independent)
    expect(result.row.decision_bridges[0].obligation_ids).toContain(independent)
  }
  expect(validatePlanSpineCoverage(input).status).toBe('pass')
  expect(validatePlanSpineCoverage(result).status).toBe('fail')
})

it.each(['required', 'alternative'])('retains independent checked %s authority at an excluded requirement coordinate', async kind => {
  const root = await mkdtemp(join(tmpdir(), 'retained-coordinate-'))
  try {
    const input = retainedCoordinateFixture(kind)
    const packet = await writeProjectionPacket(root, { fixture: input, capturedGithub: true })
    const verified = await loadVerifiedSpineProjectionInputs({ runDir: root, expectedFeatureId: 'FIX-1' })
    expect(verified.receipt.status).toBe('accepted')
    expect(verified.checkedProjection.ok).toBe(true)
    const required = verified.checkedProjection.requiredCoordinatesByRowId.get(input.rowId)
    const alternatives = verified.checkedProjection.alternativeCoordinateGroupsByRowId.get(input.rowId)
    expect(kind === 'required' ? required : alternatives[0].coordinates).toEqual([coordinate])
    expect(packet.row.coordinate_exclusions).toHaveLength(1)
    expect(packet.row.coordinate_exclusions[0].requirement_id).toBe('copy-library')
    if (kind === 'required') expect(packet.obligationLedger.obligations).toHaveLength(2)
    const proof = validatePlanSpineCoverage({ ...verified, planText: packet.planText, mapping: packet.mapping })
    expect(proof.status, proof.failures.join('; ')).toBe('pass')
    expect(proof.rows.every(row => row.status === 'pass')).toBe(true)
    expect(proof.rowProofs.get(input.rowId).witnessAssignments[0].coordinates).toEqual([coordinate])
    await rm(join(root, 'context/spine_coverage_receipt.json'))
    await expect(loadVerifiedSpineProjectionInputs({ runDir: root, expectedFeatureId: 'FIX-1' })).rejects.toThrow()
  } finally { await rm(root, { recursive: true, force: true }) }
})

it.each(['required', 'alternative'])('rejects the same coordinate when every relevant %s requirement excludes it', kind => {
  const input = excludeRetainedCoordinate(retainedCoordinateFixture(kind))
  const checked = compileSpineExecutionProjection(input)
  expect(checked.ok, checked.failures.join('; ')).toBe(true)
  expect(checked.requiredCoordinatesByRowId.get(input.rowId)).toEqual([])
  expect(checked.alternativeCoordinateGroupsByRowId.get(input.rowId).every(group => group.coordinates.length === 0)).toBe(true)
  const proof = validatePlanSpineCoverage(input)
  expect(proof.status).toBe('fail')
  expect(proof.failures.join('; ')).toMatch(/excluded execution coordinate Library-Report\/authoring/)
})

it('preserves independent authority across multiple mapped scenarios without ignoring any target', () => {
  const input = retainedCoordinateFixture()
  input.mapping[input.rowId] = ['Copy remains private', 'Second independent copy']
  input.planText += '        - <P1> Second independent copy\n            - Applies to: Library-Report/authoring\n            - Select Replace Report Filter with a copy of this filter.\n                - The report filter is an editable private copy.\n'
  const proof = validatePlanSpineCoverage(input)
  expect(proof.status, proof.failures.join('; ')).toBe('pass')
  expect(proof.rowProofs.get(input.rowId).usedScenarioTitles).toEqual(input.mapping[input.rowId])
  const excluded = excludeRetainedCoordinate(input)
  const rejected = validatePlanSpineCoverage(excluded)
  expect(rejected.status).toBe('fail')
  expect(rejected.failures.filter(failure => failure.includes('excluded execution coordinate'))).toHaveLength(2)
})

it('keeps the exact mode boundary when an independently retained coordinate shares its host', () => {
  const input = retainedCoordinateFixture(), consumption = { token: coordinate.token, mode: 'consumption' }
  input.spine.platform_matrix[0].modes.push('consumption')
  input.row.coordinate_requirements[0].target_coordinates.push(consumption)
  input.row.required_coordinates.push(consumption)
  input.row.coordinate_exclusions[0].coordinates.push(consumption)
  input.decisions['d-exclude'].coverage_coordinates.push({ kind: 'platform', ...consumption })
  input.row.decision_bridges[0].original_coordinates.push({ kind: 'platform', ...consumption })
  input.row.decision_bridges[0].subject.coordinates.push(consumption)
  const control = validatePlanSpineCoverage(input)
  expect(control.status, control.failures.join('; ')).toBe('pass')
  input.planText = input.planText.replace('Applies to: Library-Report/authoring', 'Applies to: Library-Report/authoring; Library-Report/consumption')
  const proof = validatePlanSpineCoverage(input)
  expect(proof.status).toBe('fail')
  expect(proof.failures.join('; ')).toMatch(/excluded execution coordinate Library-Report\/consumption/)
})

it('does not infer independent authority from malformed or absent checked scope', async () => {
  const input = retainedCoordinateFixture()
  const unchecked = proveProjectedSpineRow({ row: input.row, mappedScenarios: [{ title: 'Copy remains private',
    matrix: [coordinate], steps: [{ action: 'Select Replace Report Filter with a copy of this filter.', expected: 'The report filter is an editable private copy.' }] }] })
  expect(unchecked.ok).toBe(false)
  expect(unchecked.failures.join('; ')).toMatch(/excluded execution coordinate/)
  input.row.coordinate_requirements.at(-1).origin.obligation_id = 'absent-source'
  expect(compileSpineExecutionProjection(input).ok).toBe(false)
  expect(validatePlanSpineCoverage(input).status).toBe('fail')
  const root = await mkdtemp(join(tmpdir(), 'retained-coordinate-invalid-'))
  try {
    await writeProjectionPacket(root, { fixture: retainedCoordinateFixture() })
    await writeFile(join(root, 'context/spine_obligation_bindings.json'), '{}')
    await expect(loadVerifiedSpineProjectionInputs({ runDir: root, expectedFeatureId: 'FIX-1' })).rejects.toThrow()
  } finally { await rm(root, { recursive: true, force: true }) }
})

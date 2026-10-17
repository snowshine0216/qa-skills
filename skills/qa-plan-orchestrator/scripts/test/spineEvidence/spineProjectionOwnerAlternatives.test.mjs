import { expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ownerAlternativeFixture, withOwnerRequiredCoordinate, withExcludedOwnerAlternative, report, dashboard, webReport } from './fixtures/ownerAlternatives.mjs'
import { writeProjectionPacket } from './fixtures/projectionFixture.mjs'
import { loadVerifiedSpineProjectionInputs } from '../../lib/spineEvidence/spineProjectionIo.mjs'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'

async function strictProof(fixture) {
  const root = await mkdtemp(join(tmpdir(), 'owner-alternative-'))
  try {
    const packet = await writeProjectionPacket(root, { fixture })
    const verified = await loadVerifiedSpineProjectionInputs({ runDir: root, expectedFeatureId: 'FIX-1' })
    expect(verified.receipt.status).toBe('accepted')
    expect(verified.checkedProjection.ok).toBe(true)
    return validatePlanSpineCoverage({ ...verified, planText: packet.planText, mapping: packet.mapping })
  } finally { await rm(root, { recursive: true, force: true }) }
}

it.each(['equivalent', 'unresolved-technical'])('rejects %s owner alternatives absent from strictly admitted reused witnesses', async kind => {
  const proof = await strictProof(ownerAlternativeFixture(kind))
  expect(proof.status).toBe('fail')
  expect(proof.failures.join('; ')).toMatch(/owner alternative.*api-client-0/)
})

it.each(['equivalent', 'unresolved-technical'].flatMap(kind => [report, dashboard].map(choice => [kind, choice])))('accepts %s owner with either retained choice: %j', async (kind, choice) => {
  const proof = await strictProof(ownerAlternativeFixture(kind, [[report, dashboard]], [[choice]]))
  expect(proof.status, proof.failures.join('; ')).toBe('pass')
})

it('combines proved technical target witnesses across conjunctive owner groups, without requiring each link to cover every group', async () => {
  const input = ownerAlternativeFixture('unresolved-technical', [[dashboard], [webReport]], [[dashboard], [webReport]])
  const proof = await strictProof(input)
  expect(proof.status, proof.failures.join('; ')).toBe('pass')
  expect(proof.rowProofs.get(input.owner.row_id).witnessAssignments).toHaveLength(2)
  const missing = ownerAlternativeFixture('unresolved-technical', [[dashboard], [webReport]], [[dashboard], [report]])
  const rejected = await strictProof(missing)
  expect(rejected.status).toBe('fail')
  expect(rejected.failures.join('; ')).toMatch(/owner alternative.*api-client-1/)
})

it('still requires every named technical target to pass its complete UI proof', () => {
  const input = ownerAlternativeFixture('unresolved-technical', [[dashboard]], [[dashboard], [report]])
  expect(validatePlanSpineCoverage(input).status).toBe('pass')
  input.planText = input.planText.replace(/(Independent copy 1[\s\S]*?)Select Replace Report Filter with a copy of this filter\./, '$1Open the report.')
  const proof = validatePlanSpineCoverage(input)
  expect(proof.status).toBe('fail')
  expect(proof.failures.join('; ')).toMatch(/target is not proved executable/)
})

it('keeps the existing per-target owner required-coordinate union even when target union supplies all alternatives', async () => {
  const base = ownerAlternativeFixture('unresolved-technical', [[dashboard]], [[report, dashboard], [report]])
  const before = structuredClone(base)
  const input = withOwnerRequiredCoordinate(base, report)
  expect(base).toEqual(before)
  expect(input.owner).toBe(input.bindings.execution_projection.rows.at(-1))
  const positive = await strictProof(input)
  expect(positive.status, positive.failures.join('; ')).toBe('pass')
  const missing = withOwnerRequiredCoordinate(ownerAlternativeFixture('unresolved-technical', [[dashboard]], [[report, dashboard], [dashboard]]), report)
  const rejected = await strictProof(missing)
  expect(rejected.status).toBe('fail')
  expect(rejected.failures.join('; ')).toMatch(/target loses owner required coordinates: copy:Additional copy 1/)
})

it.each(['equivalent', 'unresolved-technical'])('preserves exact client/mode boundaries for %s owner choices', async kind => {
  const input = ownerAlternativeFixture(kind, [[dashboard]], [[{ ...dashboard, mode: 'consumption' }]])
  const proof = await strictProof(input)
  expect(proof.status).toBe('fail')
  expect(proof.failures.join('; ')).toMatch(/owner alternative/)
})

it.each(['equivalent', 'unresolved-technical'])('keeps an explicitly fully excluded empty %s owner group as a legitimate skip', async kind => {
  const original = ownerAlternativeFixture(kind), before = structuredClone(original)
  const input = withExcludedOwnerAlternative(original)
  expect(original).toEqual(before)
  expect(input.owner).toBe(input.bindings.execution_projection.rows.at(-1))
  const checked = compileSpineExecutionProjection(input)
  expect(checked.ok, checked.failures.join('; ')).toBe(true)
  expect(checked.alternativeCoordinateGroupsByRowId.get(input.owner.row_id)).toEqual([{ name: 'api-client-0', coordinates: [] }])
  const proof = await strictProof(input)
  expect(proof.status, proof.failures.join('; ')).toBe('pass')
})

it.each(['equivalent', 'unresolved-technical'])('fails closed on missing/malformed %s alternative metadata and receipt authority', async kind => {
  const missing = ownerAlternativeFixture(kind)
  missing.owner.coordinate_requirements = []
  expect(compileSpineExecutionProjection(missing).ok).toBe(false)
  const malformed = ownerAlternativeFixture(kind)
  delete malformed.owner.coordinate_requirements[0].alternative_group
  expect(compileSpineExecutionProjection(malformed).ok).toBe(false)
  const root = await mkdtemp(join(tmpdir(), 'owner-authority-'))
  try {
    await writeProjectionPacket(root, { fixture: ownerAlternativeFixture(kind) })
    await rm(join(root, 'context/spine_coverage_receipt.json'))
    await expect(loadVerifiedSpineProjectionInputs({ runDir: root, expectedFeatureId: 'FIX-1' })).rejects.toThrow()
    await writeProjectionPacket(root, { fixture: ownerAlternativeFixture(kind) })
    await writeFile(join(root, 'context/spine_obligation_bindings.json'), '{}')
    await expect(loadVerifiedSpineProjectionInputs({ runDir: root, expectedFeatureId: 'FIX-1' })).rejects.toThrow()
  } finally { await rm(root, { recursive: true, force: true }) }
})

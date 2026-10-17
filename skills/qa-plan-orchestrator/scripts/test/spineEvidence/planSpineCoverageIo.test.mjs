import { it, expect } from 'vitest'
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertCurrentPlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverageIo.mjs'
import { writeProjectionPacket } from './fixtures/projectionFixture.mjs'

it('binds projected plan and mapping to the verified packet generation and persists passing proof', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'projected-plan-proof-'))
  try {
    const packet = await writeProjectionPacket(runDir)
    const proof = await assertCurrentPlanSpineCoverage({ runDir, planText: packet.planText })
    expect(proof.status).toBe('pass')
    expect(JSON.parse(await readFile(join(runDir, 'context/plan_spine_coverage.json'), 'utf8'))).toEqual(proof)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it('rejects a valid redirected receipt paired with a different conventional spine generation', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'projected-plan-drift-'))
  try {
    const packet = await writeProjectionPacket(runDir)
    await mkdir(join(runDir, 'redirected'))
    await writeFile(join(runDir, 'redirected/spine.json'), packet.artifacts.spine.bytes)
    const receipt = { ...packet.receipt, dependencies: packet.receipt.dependencies.map(row => row.role === 'spine' ? { ...row, path: 'redirected/spine.json' } : row) }
    await writeFile(join(runDir, 'context/spine_coverage_receipt.json'), JSON.stringify(receipt))
    await writeFile(join(runDir, 'coverage_spine.json'), JSON.stringify({ ...packet.spine, marker: 'unbound' }))
    await expect(assertCurrentPlanSpineCoverage({ runDir, planText: packet.planText })).rejects.toThrow(/generation/i)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

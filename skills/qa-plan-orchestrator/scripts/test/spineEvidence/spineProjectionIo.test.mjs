import { it, expect } from 'vitest'
import { mkdtemp, rm, writeFile, mkdir, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadVerifiedSpineProjectionInputs } from '../../lib/spineEvidence/spineProjectionIo.mjs'
import { verifySpineCoverageReceipt } from '../../lib/spineEvidence/spineCoverageReceipt.mjs'
import { writeProjectionPacket } from './fixtures/projectionFixture.mjs'

it('returns the exact verified dependency generation for projected consumers', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'projection-io-'))
  try {
    const packet = await writeProjectionPacket(runDir)
    const input = await loadVerifiedSpineProjectionInputs({ runDir, expectedFeatureId: 'FIX-1', strict: true })
    expect(input.checkedProjection.ok).toBe(true)
    expect(input.bindings).toEqual(packet.values.bindings)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})
it('rejects raw/snapshot drift even with zero pending obligations', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'projection-decisions-'))
  try {
    const packet = await writeProjectionPacket(runDir, { snapshotDecisions: { stale: {} } })
    const check = await verifySpineCoverageReceipt({ receipt: packet.receipt, packetRoot: runDir })
    expect(check.ok).toBe(false)
    expect(check.failures.join('\n')).toMatch(/snapshot.*raw decisions/)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})
it('rejects canonical bytes conflicting with a valid redirected dependency', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'projection-generation-'))
  try {
    const packet = await writeProjectionPacket(runDir)
    await mkdir(join(runDir, 'redirected'))
    await writeFile(join(runDir, 'redirected/spine.json'), packet.artifacts.spine.bytes)
    const receipt = { ...packet.receipt, dependencies: packet.receipt.dependencies.map(row => row.role === 'spine' ? { ...row, path: 'redirected/spine.json' } : row) }
    await writeFile(join(runDir, 'context/spine_coverage_receipt.json'), JSON.stringify(receipt))
    expect((await loadVerifiedSpineProjectionInputs({ runDir, strict: true })).checkedProjection.ok).toBe(true)
    await writeFile(join(runDir, 'coverage_spine.json'), JSON.stringify({ ...packet.spine, marker: 'other generation' }))
    await expect(loadVerifiedSpineProjectionInputs({ runDir, strict: true })).rejects.toThrow(/generation/)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it('preparation rejects malformed projection before requesting an independent review', async () => {
  const { prepareSpineCoverageReceipt } = await import('../../lib/spineEvidence/prepareSpineCoverageReceipt.mjs')
  const runDir = await mkdtemp(join(tmpdir(), 'projection-prepare-'))
  try {
    const packet = await writeProjectionPacket(runDir)
    await writeFile(join(runDir, packet.paths.bindings), JSON.stringify({ ...packet.values.bindings, execution_projection: null }))
    await expect(prepareSpineCoverageReceipt({ runDir, featureId: 'FIX-1' })).rejects.toThrow(/SPINE_EXECUTION_PROJECTION_INVALID/)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it('receipt verification rejects dependency directories that escape the packet through a symlink', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'projection-confined-'))
  const outside = await mkdtemp(join(tmpdir(), 'projection-outside-'))
  try {
    const packet = await writeProjectionPacket(runDir)
    await writeFile(join(outside, 'spine.json'), packet.artifacts.spine.bytes)
    await symlink(outside, join(runDir, 'redirected'))
    const receipt = { ...packet.receipt, dependencies: packet.receipt.dependencies.map(row => row.role === 'spine' ? { ...row, path: 'redirected/spine.json' } : row) }
    expect((await verifySpineCoverageReceipt({ receipt, packetRoot: runDir })).ok).toBe(false)
  } finally { await rm(runDir, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }) }
})

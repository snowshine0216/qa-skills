import { afterEach, describe, expect, it } from 'vitest'
import { rm } from 'node:fs/promises'
import { syncPlan } from '../../../lib/progress-tracking/planSync.mjs'
import { readObjectsManifest } from '../../../lib/object-provisioning/objectsRepository.mjs'
import { fixture, tree } from '../planSync.fixtures.mjs'
import { matrixFixture, adoptionPacket, component } from './readiness.fixtures.mjs'

const dirs = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })

describe('preparation-only fixture adoption', () => {
  it.each([false, true])('rejects a hash-bound matrix created promotion before any publication (dryRun=%s)', async (dryRun) => {
    const f = await matrixFixture(); dirs.push(f.runDir)
    const objects = { ...f.objects, objects: f.objects.objects.map((entry, index) => index === 0 ? { ...entry, created: true } : entry) }
    const adoptionPath = await adoptionPacket(f, objects)
    const before = await tree(f.runDir)
    await expect(syncPlan(f.runDir, { adoptionPath, dryRun })).rejects.toMatchObject({ code: 'SYNC_FIXTURE_READINESS_FORBIDDEN' })
    expect(await tree(f.runDir)).toEqual(before)
    expect((await readObjectsManifest(f.runDir)).objects[0].created).toBe(false)
    expect(Object.keys(await tree(f.runDir)).filter((path) => path.endsWith('result.json'))).toEqual([])
  })

  it.each(['matrix', 'legacy'])('rejects %s status-only created promotion without publishing', async (shape) => {
    const f = await (shape === 'matrix' ? matrixFixture() : fixture()); dirs.push(f.runDir)
    const collection = shape === 'matrix' ? 'objects' : 'strategy_objects'
    const objects = { ...f.objects, [collection]: f.objects[collection].map((entry, index) => index === 0 ? { ...entry, status: 'created' } : entry) }
    const adoptionPath = await adoptionPacket(f, objects)
    const before = await tree(f.runDir)
    await expect(syncPlan(f.runDir, { adoptionPath })).rejects.toMatchObject({ code: 'SYNC_FIXTURE_READINESS_FORBIDDEN' })
    expect(await tree(f.runDir)).toEqual(before)
  })

  it('rejects a ready component on a still-partial object before publishing', async () => {
    const f = await fixture(); dirs.push(f.runDir)
    const objects = { ...f.objects, strategy_objects: f.objects.strategy_objects.map((entry, index) => index === 0
      ? { ...entry, status: 'partial', components: [component('grid'), component('selector', 'failed')] } : entry) }
    const adoptionPath = await adoptionPacket(f, objects)
    const before = await tree(f.runDir)
    await expect(syncPlan(f.runDir, { adoptionPath })).rejects.toMatchObject({ code: 'SYNC_FIXTURE_READINESS_FORBIDDEN' })
    expect(await tree(f.runDir)).toEqual(before)
  })

  it.each([false, true])('adopts matrix edits while retaining existing fixture readiness (alreadyReady=%s)', async (alreadyReady) => {
    const f = await matrixFixture((objects) => ({ ...objects, objects: objects.objects.map((entry, index) => index === 0 && alreadyReady
      ? { ...entry, created: true, status: 'created', components: [component('grid')] } : entry) })); dirs.push(f.runDir)
    const objects = { ...f.objects, objects: f.objects.objects.map((entry, index) => index === 1 ? { ...entry, notes: 'Authored preparation note' } : entry) }
    const adoptionPath = await adoptionPacket(f, objects)
    const before = await tree(f.runDir)
    expect(await syncPlan(f.runDir, { adoptionPath, dryRun: true })).toMatchObject({ status: 'valid' })
    expect(await tree(f.runDir)).toEqual(before)
    expect(await syncPlan(f.runDir, { adoptionPath })).toMatchObject({ status: 'synchronized' })
    const persisted = await readObjectsManifest(f.runDir)
    expect(persisted.objects[0]).toEqual(f.objects.objects[0])
    expect(persisted.objects[1].notes).toBe('Authored preparation note')
    expect(Object.keys(await tree(f.runDir)).filter((path) => path.endsWith('result.json'))).toEqual([])
  })
})

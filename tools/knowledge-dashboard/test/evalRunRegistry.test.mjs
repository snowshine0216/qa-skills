import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEvaluationRunRegistry } from '../lib/evalRunRegistry.mjs'
import { createSyncOperationLock } from '../lib/syncOperationLock.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const freshRoots = () => {
  const outputRoot = mkdtempSync(join(tmpdir(), 'eval-registry-'))
  roots.push(outputRoot)
  return { outputRoot, evaluationRoot: join(outputRoot, 'knowledge-corpus'), stateRoot: join(outputRoot, 'knowledge-dashboard') }
}
const fixedId = ({ suite }) => `eval-${suite}-20260804T000000000Z-11111111`

describe('evaluation run registry', () => {
  it('persists progress, survives registry reload, and records journal events', async () => {
    const roots = freshRoots()
    const journal = { append: vi.fn() }
    const adapter = async ({ update }) => {
      await update({ phase: 'suite', percent: 30, completed: 10, total: 33 })
      return { status: 'completed', result_digest: 'sha256:done', case_count: 33, mutation_count: 11, network_attempts: 0 }
    }
    const registry = await createEvaluationRunRegistry({ roots, adapter, journal, identity: fixedId })
    const started = await registry.start({ suite: 'retrieval-all' })
    await vi.waitUntil(async () => (await registry.get(started.run_id)).status === 'completed')
    await registry.waitForIdle()
    const complete = await registry.get(started.run_id)
    expect(complete).toMatchObject({ status: 'completed', percent: 100, case_count: 33, mutation_count: 11, network_attempts: 0 })
    expect(complete.progress).toEqual(expect.arrayContaining([expect.objectContaining({ phase: 'suite', percent: 30 })]))
    const reloaded = await createEvaluationRunRegistry({ roots, adapter, identity: fixedId })
    expect((await reloaded.list())[0]).toMatchObject({ run_id: started.run_id, status: 'completed' })
    expect(journal.append).toHaveBeenCalledWith(expect.objectContaining({ type: 'evaluation.completed', run_id: started.run_id }))
  })

  it('fails durably, rejects unknown suites, and enforces the shared operation lock', async () => {
    const roots = freshRoots()
    let release
    const lease = { release: vi.fn(async () => release?.()) }
    const operationLock = { acquire: vi.fn(async () => lease) }
    const adapter = async () => { throw new Error('fixture evaluation failed') }
    const registry = await createEvaluationRunRegistry({ roots, adapter, operationLock, identity: fixedId })
    await expect(registry.start({ suite: 'admission' })).rejects.toThrow(/supported suite/i)
    await expect(registry.start({ suite: 'golden' })).rejects.toThrow(/supported suite/i)
    await expect(registry.start({ suite: 'all' })).rejects.toThrow(/supported suite/i)
    const started = await registry.start({ suite: 'phase45' })
    await vi.waitUntil(async () => (await registry.get(started.run_id)).status === 'failed')
    await registry.waitForIdle()
    expect(await registry.get(started.run_id)).toMatchObject({ status: 'failed', error: 'fixture evaluation failed' })
    expect(operationLock.acquire).toHaveBeenCalledWith(expect.objectContaining({ operation: 'evaluation' }))
    expect(lease.release).toHaveBeenCalled()
  })

  it('cannot start while a sync owns the production operation lock', async () => {
    const roots = freshRoots()
    const operationLock = createSyncOperationLock({ syncRoot: roots.stateRoot })
    const syncLease = await operationLock.acquire({ runId: 'sync-in-progress', mode: 'start', operation: 'sync' })
    const registry = await createEvaluationRunRegistry({
      roots, operationLock, identity: fixedId, adapter: async () => ({ status: 'completed' }),
    })
    try {
      await expect(registry.start({ suite: 'retrieval-all' })).rejects.toThrow(/active sync/i)
    } finally { await syncLease.release() }
  })

  it('releases the shared operation lease before publishing completion', async () => {
    const roots = freshRoots()
    const order = []
    const operationLock = {
      acquire: async () => ({ release: async () => { order.push('lease-released') } }),
    }
    const journal = { append: async event => { order.push(event.type) } }
    const registry = await createEvaluationRunRegistry({
      roots, operationLock, journal, identity: fixedId,
      adapter: async () => ({ status: 'completed' }),
    })

    await registry.start({ suite: 'retrieval-all' })
    await registry.waitForIdle()

    expect(order.indexOf('lease-released')).toBeLessThan(order.indexOf('evaluation.completed'))
  })

  it('retries a transient lease release failure instead of marking a stuck lease released', async () => {
    const roots = freshRoots()
    let releases = 0
    const operationLock = {
      acquire: async () => ({ release: async () => {
        releases += 1
        if (releases === 1) throw new Error('temporary lease release failure')
      } }),
    }
    const registry = await createEvaluationRunRegistry({
      roots, operationLock, identity: fixedId,
      adapter: async () => ({ status: 'completed' }),
    })

    const started = await registry.start({ suite: 'phase0' })
    await registry.waitForIdle()

    expect(releases).toBe(2)
    expect(await registry.get(started.run_id)).toMatchObject({ status: 'failed', error: 'temporary lease release failure' })
  })
})

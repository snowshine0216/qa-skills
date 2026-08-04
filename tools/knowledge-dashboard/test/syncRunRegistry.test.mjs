import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSyncRunRegistry } from '../lib/syncRunRegistry.mjs'

const temporaryRoots = []
const freshRoots = () => {
  const outputRoot = mkdtempSync(join(tmpdir(), 'sync-registry-'))
  temporaryRoots.push(outputRoot)
  return { outputRoot, syncRoot: join(outputRoot, 'strategy-knowledge', 'confluence-sync') }
}

afterEach(() => temporaryRoots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const configured = [{ source_id: 'cqt-feature-qa', release: '26.08' }]
const fixedIdentity = () => 'cqt-feature-qa-26.08-20260804T000000123Z-11111111'

describe('canonical sync run registry', () => {
  it('persists one configured run in the canonical run directory and indexes it', async () => {
    const roots = freshRoots()
    const adapter = async ({ update }) => {
      await update({ phase_id: 'S1', phase_name: 'Freeze scope', completed: 17, total: 17 })
      return { status: 'awaiting-review', snapshot_id: 'sha256:snapshot', counts: { writes: 4, downloads: 2 } }
    }
    const registry = await createSyncRunRegistry({ roots, configured, adapter, identity: fixedIdentity })
    const started = await registry.start({ source_id: 'cqt-feature-qa', release: '26.08' })
    await vi.waitUntil(async () => (await registry.get(started.run_id)).status === 'awaiting-review')
    await registry.waitForIdle()

    const runDir = join(roots.syncRoot, 'runs', started.run_id)
    expect(existsSync(join(runDir, 'run.json'))).toBe(true)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(true)
    expect(JSON.parse(readFileSync(join(roots.syncRoot, 'index.json'), 'utf8')).runs).toHaveLength(1)
    expect(JSON.parse(readFileSync(join(roots.syncRoot, 'latest-by-source-release.json'), 'utf8')))
      .toEqual({ 'cqt-feature-qa/26.08': started.run_id })
  })

  it('records all S1-S5 phases even when the terminal result is partial', async () => {
    const roots = freshRoots()
    const adapter = async ({ update }) => {
      for (const [phase_id, phase_name] of [
        ['S1', 'Freeze scope'], ['S2', 'Mirror evidence'], ['S3', 'Convert and diagnose'],
        ['S4', 'Derive candidates'], ['S5', 'Index and finalize'],
      ]) await update({ phase_id, phase_name, completed: 16, total: 17 })
      return { status: 'partial', blockers: [{ page_id: 'broken-xmind' }] }
    }
    const registry = await createSyncRunRegistry({ roots, configured, adapter, identity: fixedIdentity })
    const started = await registry.start(configured[0])
    await vi.waitUntil(async () => (await registry.get(started.run_id)).status === 'partial')
    await registry.waitForIdle()
    const finished = await registry.get(started.run_id)

    expect(finished.phases.map(phase => [phase.phase_id, phase.phase_name, phase.status])).toEqual([
      ['S1', 'Freeze scope', 'complete'], ['S2', 'Mirror evidence', 'complete'],
      ['S3', 'Convert and diagnose', 'complete'], ['S4', 'Derive candidates', 'complete'],
      ['S5', 'Index and finalize', 'complete'],
    ])
  })

  it('keeps distinct history for unchanged runs and marks only the newest run latest', async () => {
    const roots = freshRoots()
    const ids = [
      'cqt-feature-qa-26.08-20260804T000000123Z-11111111',
      'cqt-feature-qa-26.08-20260804T000000123Z-22222222',
    ]
    let call = 0
    const adapter = async () => ({
      status: 'awaiting-review', snapshot_id: 'sha256:same-snapshot',
      counts: call++ === 0 ? { writes: 17, downloads: 30 } : { writes: 0, downloads: 0 },
    })
    const registry = await createSyncRunRegistry({ roots, configured, adapter, identity: () => ids.shift() })
    const first = await registry.start(configured[0])
    await vi.waitUntil(async () => (await registry.get(first.run_id)).status === 'awaiting-review')
    await registry.waitForIdle()
    const second = await registry.start(configured[0])
    await vi.waitUntil(async () => (await registry.get(second.run_id)).status === 'awaiting-review')
    await registry.waitForIdle()

    const history = await registry.list()
    expect(history.map(run => run.run_id)).toEqual([second.run_id, first.run_id])
    expect(history.map(run => run.is_latest)).toEqual([true, false])
    expect(history[0]).toMatchObject({ previous_run_id: first.run_id, snapshot_id: 'sha256:same-snapshot', counts: { writes: 0, downloads: 0 } })
  })

  it('appends resume and retry attempts under one logical run ID', async () => {
    const roots = freshRoots()
    let call = 0
    const adapter = async () => ({ status: call++ === 0 ? 'partial' : 'awaiting-review' })
    const registry = await createSyncRunRegistry({ roots, configured, adapter, identity: fixedIdentity })
    const started = await registry.start(configured[0])
    await vi.waitUntil(async () => (await registry.get(started.run_id)).status === 'partial')
    await registry.waitForIdle()
    await registry.resume(started.run_id)
    await vi.waitUntil(async () => {
      const run = await registry.get(started.run_id)
      return run.status === 'awaiting-review' && run.attempts.length === 2
    })
    await registry.waitForIdle()
    await registry.retryFailed(started.run_id)
    await vi.waitUntil(async () => {
      const run = await registry.get(started.run_id)
      return run.status === 'awaiting-review' && run.attempts.length === 3
    })
    await registry.waitForIdle()

    const finished = await registry.get(started.run_id)
    expect(finished.run_id).toBe(started.run_id)
    expect(finished.attempts.map(attempt => [attempt.attempt_id, attempt.mode])).toEqual([
      [`${started.run_id}-a001`, 'start'], [`${started.run_id}-a002`, 'resume'],
      [`${started.run_id}-a003`, 'retry-failed'],
    ])
  })

  it('enforces one global sync lock across registry instances', async () => {
    const roots = freshRoots()
    let finish
    const adapter = () => new Promise(resolve => { finish = resolve })
    const firstRegistry = await createSyncRunRegistry({ roots, configured, adapter, identity: fixedIdentity })
    const secondRegistry = await createSyncRunRegistry({
      roots, configured, adapter,
      identity: () => 'cqt-feature-qa-26.08-20260804T000000123Z-22222222',
    })
    await firstRegistry.start(configured[0])
    await expect(secondRegistry.start(configured[0])).rejects.toThrow(/active sync/i)
    await vi.waitUntil(() => typeof finish === 'function')
    finish({ status: 'awaiting-review' })
    await vi.waitUntil(async () => (await firstRegistry.list())[0]?.status === 'awaiting-review')
    await firstRegistry.waitForIdle()
  })

  it('releases the shared operation lease before publishing terminal state', async () => {
    const roots = freshRoots()
    const order = []
    const operationLock = {
      acquire: async () => ({ release: async () => { order.push('lease-released') } }),
    }
    const journal = { append: async event => { order.push(event.type) } }
    const registry = await createSyncRunRegistry({
      roots, configured, operationLock, journal, identity: fixedIdentity,
      adapter: async () => ({ status: 'awaiting-review' }),
    })

    await registry.start(configured[0])
    await registry.waitForIdle()

    expect(order.indexOf('lease-released')).toBeLessThan(order.indexOf('attempt-finished'))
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
    const registry = await createSyncRunRegistry({
      roots, configured, operationLock, identity: fixedIdentity,
      adapter: async () => ({ status: 'awaiting-review' }),
    })

    const started = await registry.start(configured[0])
    await registry.waitForIdle()

    expect(releases).toBe(2)
    expect(await registry.get(started.run_id)).toMatchObject({ status: 'failed', error: 'temporary lease release failure' })
  })
})

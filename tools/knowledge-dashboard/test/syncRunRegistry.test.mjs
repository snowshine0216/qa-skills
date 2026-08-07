import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSyncRunRegistry } from '../lib/syncRunRegistry.mjs'
import { createSyncOperationLock } from '../lib/syncOperationLock.mjs'
import { runConfluenceSync } from '../../../skills/strategy-knowledge/scripts/lib/confluence-sync/syncCommand.mjs'

const directories = []
const freshRoots = () => {
  const outputRoot = mkdtempSync(join(tmpdir(), 'sync-registry-'))
  directories.push(outputRoot)
  return { outputRoot, syncRoot: join(outputRoot, 'sync') }
}
const targets = [
  { source_id: 'source-a', release: '26.08', page_id: 'a', title: 'A' },
  { source_id: 'source-b', release: '26.08', page_id: 'b', title: 'B' },
]
const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), '../../../skills/strategy-knowledge/scripts/test/fixtures/confluence-tree')
const fixtureConfig = join(fixtureDir, 'source-config.json')
const identity = suffix => () => `sync-release-20260804T000000123Z-${suffix}`
const syncAdapter = start => ({ discover: async () => targets, start })

afterEach(() => directories.splice(0).forEach(directory => rmSync(directory, { recursive: true, force: true })))

describe('scoped sync run registry', () => {
  it('persists an atomically indexed parent, append-only events, and all phase progress', async () => {
    const roots = freshRoots()
    const registry = await createSyncRunRegistry({
      roots, configured: targets, identity: identity('11111111'),
      adapter: syncAdapter(async ({ update }) => {
        for (const [phase_id, phase_name] of [['S1', 'Freeze scope'], ['S2', 'Mirror evidence'], ['S3', 'Convert and diagnose'], ['S4', 'Derive candidates'], ['S5', 'Index and finalize']]) await update({ phase_id, phase_name, completed: 1, total: 1 })
        return { status: 'awaiting-review', snapshot_id: 'sha256:snapshot', counts: { writes: 2, downloads: 1 } }
      }),
    })
    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()

    const directory = join(roots.syncRoot, 'runs', started.run_id)
    const run = await registry.get(started.run_id)
    expect(existsSync(join(directory, 'run.json'))).toBe(true)
    expect(readFileSync(join(roots.syncRoot, 'index.json'), 'utf8')).toContain(started.run_id)
    expect(readFileSync(join(directory, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).map(event => event.type))
      .toEqual(expect.arrayContaining(['run-created', 'attempt-started', 'phase-progress', 'attempt-finished']))
    expect(run.phases.map(phase => phase.status)).toEqual(['complete', 'complete', 'complete', 'complete', 'complete'])
  })

  it('aggregates every terminal child-state combination deterministically', async () => {
    const statuses = ['awaiting-review', 'partial', 'failed', 'interrupted']
    for (const left of statuses) for (const right of statuses) {
      const roots = freshRoots()
      const registry = await createSyncRunRegistry({
        roots, configured: targets, identity: identity(`${left[0]}${right[0]}000000`),
        adapter: syncAdapter(async ({ source_id }) => ({ status: source_id === 'source-a' ? left : right })),
      })
      const started = await registry.startScope({ scope: 'all-releases' })
      await registry.waitForIdle()
      const expected = left === 'awaiting-review' && right === 'awaiting-review'
        ? 'awaiting-review' : left === 'failed' && right === 'failed' ? 'failed' : 'partial'
      expect(await registry.get(started.run_id)).toMatchObject({ status: expected, completed_targets: 2, total_targets: 2 })
    }
  })

  it('interrupts a target when the adapter omits its required terminal status', async () => {
    const registry = await createSyncRunRegistry({
      roots: freshRoots(), configured: targets.slice(0, 1), identity: identity('missing001'),
      adapter: { discover: async () => targets.slice(0, 1), start: async () => ({}) },
    })

    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()

    expect(await registry.get(started.run_id)).toMatchObject({
      status: 'interrupted',
      error: expect.stringMatching(/status/i),
      target_results: [expect.objectContaining({
        target_key: 'source-a::26.08', status: 'interrupted', retry_eligible: true, resume_eligible: true,
      })],
    })
  })

  it('reports queued then running parent state from the active attempt, not child completion', async () => {
    let release
    let calls = 0
    const registry = await createSyncRunRegistry({
      roots: freshRoots(), configured: targets, identity: identity('22222222'),
      adapter: syncAdapter(() => calls++ === 0
        ? new Promise(resolve => { release = resolve })
        : Promise.resolve({ status: 'awaiting-review' })),
    })
    const started = await registry.startScope({ scope: 'all-releases' })
    expect((await registry.get(started.run_id)).status).toBe('queued')
    await vi.waitUntil(() => typeof release === 'function')
    expect((await registry.get(started.run_id)).status).toBe('running')
    release({ status: 'awaiting-review' })
    await registry.waitForIdle()
  })

  it('resumes a transport-interrupted frozen target set under its original run ID', async () => {
    const executions = []
    let discoveries = 0
    let throwForSourceB = true
    const frozenTargets = [...targets, { source_id: 'source-c', release: '26.08', page_id: 'c', title: 'C' }]
    const registry = await createSyncRunRegistry({
      roots: freshRoots(), configured: frozenTargets, identity: identity('23232323'),
      adapter: { discover: async () => { discoveries += 1; return frozenTargets }, start: async ({ source_id }) => {
        executions.push(source_id)
        if (source_id === 'source-b' && throwForSourceB) {
          throwForSourceB = false
          throw new Error('network lost')
        }
        return { status: 'awaiting-review', snapshot_id: 'sha256:source-a', items: [{ item_id: 'source-a' }] }
      } },
    })
    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()
    expect(await registry.get(started.run_id)).toMatchObject({
      status: 'interrupted', completed_targets: 2,
      target_results: expect.arrayContaining([
        expect.objectContaining({ target_key: 'source-a::26.08', status: 'awaiting-review', resume_eligible: false }),
        expect.objectContaining({ target_key: 'source-b::26.08', status: 'interrupted', resume_eligible: true }),
        expect.objectContaining({ target_key: 'source-c::26.08', status: 'queued', resume_eligible: true }),
      ]),
    })
    await registry.resume(started.run_id)
    await registry.waitForIdle()
    const completed = await registry.get(started.run_id)
    expect(completed).toMatchObject({ run_id: started.run_id, status: 'awaiting-review', completed_targets: 3 })
    expect(completed.attempts.map(attempt => [attempt.mode, attempt.target_keys])).toEqual([
      ['start', ['source-a::26.08', 'source-b::26.08', 'source-c::26.08']],
      ['resume', ['source-b::26.08', 'source-c::26.08']],
    ])
    expect(executions).toEqual(['source-a', 'source-b', 'source-b', 'source-c'])
    expect(discoveries).toBe(1)
  })

  it('records two real unchanged audit runs with stable artifact/result digests and no second-run effects', async () => {
    const ids = [identity('33333331'), identity('33333332')]
    const roots = freshRoots()
    const mirrorRoot = join(roots.outputRoot, 'mirror')
    const registry = await createSyncRunRegistry({
      roots, configured: [{ source_id: 'fixture-source', release: '26.08' }], identity: () => ids.shift()(),
      adapter: {
        discover: async () => [{ source_id: 'fixture-source', release: '26.08' }],
        start: async ({ operationLease, release, run_id, update }) => {
          const execution = await runConfluenceSync({
            configPath: fixtureConfig, fixtureDir, outputDir: mirrorRoot, release, runId: run_id,
            operationLease, onProgress: update,
          })
          return {
            status: execution.report.status, snapshot_id: execution.manifest.snapshot_id,
            result_digest: execution.manifest.snapshot_id, counts: execution.report.counts,
            artifacts: execution.manifest.pages.map(page => ({ artifact_id: page.artifact_id, digest: page.body_sha256 })),
          }
        },
      },
    })
    const first = await registry.startScope({ scope: 'all-releases' }); await registry.waitForIdle()
    const second = await registry.startScope({ scope: 'all-releases' }); await registry.waitForIdle()
    const [newest, older] = await registry.list()
    expect([newest.run_id, older.run_id]).toEqual([second.run_id, first.run_id])
    expect([newest.is_latest, older.is_latest]).toEqual([true, false])
    expect(newest.counts).toEqual({ writes: 0, downloads: 0 })
    expect(newest.target_results.map(result => [result.snapshot_id, result.result_digest, result.artifacts]))
      .toEqual(older.target_results.map(result => [result.snapshot_id, result.result_digest, result.artifacts]))
  })

  it('freezes targets and retains the logical run ID while retrying only eligible targets', async () => {
    const seen = []
    let attempt = 0
    let discoveries = 0
    const registry = await createSyncRunRegistry({
      roots: freshRoots(), configured: targets, identity: identity('44444444'),
      adapter: {
        discover: async () => discoveries++ === 0 ? targets : [{ source_id: 'new-source', release: '99.99' }],
        start: async target => {
          seen.push([attempt, target.target_key])
          return attempt++ < 2 && target.source_id === 'source-a'
            ? { status: 'failed', retry_eligible: true } : { status: 'awaiting-review' }
        },
      },
    })
    const started = await registry.startScope({ scope: 'all-releases' })
    expect(started.targets.every(Object.isFrozen)).toBe(true)
    await registry.waitForIdle()
    const frozen = (await registry.get(started.run_id)).targets
    attempt = 10
    await registry.retryFailed(started.run_id)
    await registry.waitForIdle()
    const finished = await registry.get(started.run_id)
    expect(finished.run_id).toBe(started.run_id)
    expect(finished.targets).toEqual(frozen)
    expect(finished.attempts.map(item => [item.mode, item.target_keys.length])).toEqual([['start', 2], ['retry-failed', 1]])
    expect(seen.at(-1)[1]).toBe(frozen[0].target_key)
  })

  it('keeps complete history in deterministic created-at/run-ID order without a slice', async () => {
    const ids = ['11111111', '22222222', '33333333'].map(identity)
    const registry = await createSyncRunRegistry({
      roots: freshRoots(), configured: targets.slice(0, 1), identity: () => ids.shift()(),
      now: () => new Date('2026-08-04T00:00:00.000Z'),
      adapter: syncAdapter(async () => ({ status: 'awaiting-review' })),
    })
    for (let index = 0; index < 3; index += 1) {
      await registry.startScope({ scope: 'all-releases' })
      await registry.waitForIdle()
    }
    expect((await registry.list()).map(run => run.run_id)).toEqual([
      'sync-release-20260804T000000123Z-33333333',
      'sync-release-20260804T000000123Z-22222222',
      'sync-release-20260804T000000123Z-11111111',
    ])
  })

  it('allows resume only for interrupted runs with resume-eligible frozen targets', async () => {
    let calls = 0
    const registry = await createSyncRunRegistry({
      roots: freshRoots(), configured: targets.slice(0, 1), identity: identity('55555555'),
      adapter: syncAdapter(async () => calls++ === 0 ? { status: 'interrupted', resume_eligible: true } : { status: 'awaiting-review' }),
    })
    const started = await registry.startScope({ scope: 'all-releases' }); await registry.waitForIdle()
    await registry.resume(started.run_id); await registry.waitForIdle()
    expect((await registry.get(started.run_id)).attempts.map(item => item.mode)).toEqual(['start', 'resume'])
  })

  it('fails closed for discovery, duplicate, zero-target, stale, and ineligible retry cases', async () => {
    const roots = freshRoots()
    const failedDiscovery = await createSyncRunRegistry({ roots, configured: targets, adapter: { discover: async () => { throw new Error('offline') }, start: vi.fn() } })
    await expect(failedDiscovery.startScope({ scope: 'all-releases' })).rejects.toMatchObject({ code: 'SYNC_DISCOVERY_FAILED' })
    expect(await failedDiscovery.list()).toEqual([])
    const duplicate = await createSyncRunRegistry({ roots: freshRoots(), configured: targets, adapter: { discover: async () => [targets[0], targets[0]], start: vi.fn() } })
    await expect(duplicate.startScope({ scope: 'all-releases' })).rejects.toMatchObject({ code: 'DUPLICATE_SYNC_TARGET' })
    const empty = await createSyncRunRegistry({ roots: freshRoots(), configured: [], adapter: { discover: async () => [], start: vi.fn() } })
    await expect(empty.startScope({ scope: 'all-releases' })).rejects.toMatchObject({ code: 'NO_SYNC_TARGETS' })
    await expect(empty.startScope({ scope: 'release', release: '26.99' })).rejects.toMatchObject({ code: 'STALE_RELEASE_SCOPE' })
    const complete = await createSyncRunRegistry({ roots: freshRoots(), configured: targets.slice(0, 1), identity: identity('66666666'), adapter: syncAdapter(async () => ({ status: 'awaiting-review' })) })
    const started = await complete.startScope({ scope: 'all-releases' }); await complete.waitForIdle()
    await expect(complete.retryFailed(started.run_id)).rejects.toMatchObject({ code: 'NO_ELIGIBLE_SYNC_TARGETS' })
  })

  it('returns no recovery eligibility for legacy and target-result-exhausted runs', async () => {
    const roots = freshRoots()
    const registry = await createSyncRunRegistry({ roots, configured: targets, adapter: syncAdapter(async () => ({ status: 'awaiting-review' })) })
    const records = [
      { run_id: 'legacy-exhausted', source_id: 'source-a', release: '26.08', status: 'awaiting-review', created_at: '2026-08-04T00:00:00.000Z', updated_at: '2026-08-04T00:00:00.000Z' },
      { run_id: 'current-exhausted', scope: 'release', selected_release: '26.08', status: 'partial', targets: [targets[0]], created_at: '2026-08-04T00:00:01.000Z', updated_at: '2026-08-04T00:00:01.000Z' },
    ]
    for (const record of records) {
      const directory = join(roots.syncRoot, 'runs', record.run_id)
      mkdirSync(directory, { recursive: true })
      writeFileSync(join(directory, 'run.json'), JSON.stringify(record))
      await expect(registry.retryFailed(record.run_id)).rejects.toMatchObject({ code: 'NO_ELIGIBLE_SYNC_TARGETS' })
      expect((await registry.get(record.run_id)).recovery).toEqual({ resume_eligible: false, retry_eligible: false, resume_target_keys: [], retry_target_keys: [] })
    }
  })

  it('enforces one shared operation lock and releases it before terminal publication', async () => {
    const roots = freshRoots()
    let finish
    let calls = 0
    const adapter = syncAdapter(() => calls++ === 0
      ? new Promise(resolve => { finish = resolve })
      : Promise.resolve({ status: 'awaiting-review' }))
    const first = await createSyncRunRegistry({ roots, configured: targets, adapter, identity: identity('77777771') })
    const second = await createSyncRunRegistry({ roots, configured: targets, adapter, identity: identity('77777772') })
    await first.startScope({ scope: 'all-releases' })
    await expect(second.startScope({ scope: 'all-releases' })).rejects.toMatchObject({ code: 'ACTIVE_SYNC_OPERATION' })
    await vi.waitUntil(() => typeof finish === 'function')
    finish({ status: 'awaiting-review' })
    await first.waitForIdle()
  })

  it('keeps completed targets terminal when transient lease cleanup succeeds on retry', async () => {
    const roots = freshRoots()
    let effects = 0
    let releases = 0
    const registry = await createSyncRunRegistry({
      roots, configured: targets.slice(0, 1), identity: identity('77777773'),
      adapter: {
        discover: async () => targets.slice(0, 1),
        start: async () => {
          effects += 1
          return { status: 'awaiting-review', snapshot_id: 'sha256:completed' }
        },
      },
      operationLock: {
        acquire: async () => ({
          release: async () => {
            releases += 1
            if (releases === 1) throw new Error('temporary lease release failure')
          },
        }),
      },
    })

    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()

    const completed = await registry.get(started.run_id)
    expect(releases).toBe(2)
    expect(completed).toMatchObject({
      status: 'awaiting-review',
      target_results: [expect.objectContaining({
        target_key: 'source-a::26.08', status: 'awaiting-review',
        retry_eligible: false, resume_eligible: false,
      })],
      attempts: [expect.objectContaining({ status: 'awaiting-review', error: null })],
      recovery: { resume_eligible: false, retry_eligible: false, resume_target_keys: [], retry_target_keys: [] },
    })
    await expect(registry.resume(started.run_id)).rejects.toMatchObject({ code: 'NO_ELIGIBLE_SYNC_TARGETS' })
    await expect(registry.retryFailed(started.run_id)).rejects.toMatchObject({ code: 'NO_ELIGIBLE_SYNC_TARGETS' })
    expect(effects).toBe(1)
  })

  it('does not publish awaiting-review when lease cleanup fails permanently', async () => {
    const roots = freshRoots()
    const registry = await createSyncRunRegistry({
      roots, configured: targets.slice(0, 1), identity: identity('77777781'),
      adapter: {
        discover: async () => targets.slice(0, 1),
        start: async () => ({ status: 'awaiting-review', snapshot_id: 'sha256:completed' }),
      },
      operationLock: {
        acquire: async () => ({ release: async () => { throw new Error('permanent lease release failure') } }),
      },
    })

    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()

    expect(await registry.get(started.run_id)).toMatchObject({
      status: 'interrupted',
      error: 'permanent lease release failure',
      target_results: [expect.objectContaining({ status: 'awaiting-review' })],
      attempts: [expect.objectContaining({ status: 'interrupted', error: 'permanent lease release failure' })],
    })
  })

  it('observes a background failure when terminal and recovery persistence both fail', async () => {
    const roots = freshRoots()
    const unhandled = []
    const observeUnhandled = error => unhandled.push(error)
    process.on('unhandledRejection', observeUnhandled)
    const registry = await createSyncRunRegistry({
      roots, configured: targets.slice(0, 1), identity: identity('77777782'),
      adapter: {
        discover: async () => targets.slice(0, 1),
        start: async () => ({ status: 'awaiting-review', snapshot_id: 'sha256:completed' }),
      },
      journal: { append: async event => {
        if (['attempt-finished', 'attempt-failed'].includes(event.type)) {
          throw new Error(`injected ${event.type} persistence failure`)
        }
      } },
    })

    try {
      await registry.startScope({ scope: 'all-releases' })
      await expect(registry.waitForIdle()).rejects.toThrow('injected attempt-failed persistence failure')
      await new Promise(resolve => setImmediate(resolve))
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', observeUnhandled)
    }
  })

  it('releases the real lease and resumes safely after attempt-started journal persistence fails', async () => {
    const roots = freshRoots()
    const lock = createSyncOperationLock({ syncRoot: roots.syncRoot })
    let effects = 0
    let failed = false
    const registry = await createSyncRunRegistry({
      roots, configured: targets.slice(0, 1), identity: identity('77777774'), operationLock: lock,
      adapter: {
        discover: async () => targets.slice(0, 1),
        start: async () => {
          effects += 1
          return { status: 'awaiting-review', snapshot_id: 'sha256:resumed' }
        },
      },
      journal: { append: async event => {
        if (event.type === 'attempt-started' && !failed) {
          failed = true
          throw new Error('journal unavailable')
        }
      } },
    })

    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()

    const interrupted = await registry.get(started.run_id)
    expect(await lock.inspect()).not.toMatchObject({ state: 'live' })
    expect(interrupted).toMatchObject({
      status: 'interrupted', target_results: [expect.objectContaining({
        target_key: 'source-a::26.08', status: 'queued', resume_eligible: true,
      })],
      recovery: { resume_eligible: true, retry_eligible: false, resume_target_keys: ['source-a::26.08'], retry_target_keys: [] },
    })
    expect(effects).toBe(0)

    await registry.resume(started.run_id)
    await registry.waitForIdle()
    expect(await lock.inspect()).not.toMatchObject({ state: 'live' })
    expect((await registry.get(started.run_id)).recovery).toEqual({ resume_eligible: false, retry_eligible: false, resume_target_keys: [], retry_target_keys: [] })
    expect(effects).toBe(1)
  })

  it('releases the real lease without re-executing a durable target after target-finished journal failure', async () => {
    const roots = freshRoots()
    const lock = createSyncOperationLock({ syncRoot: roots.syncRoot })
    let effects = 0
    let failed = false
    const registry = await createSyncRunRegistry({
      roots, configured: targets.slice(0, 1), identity: identity('77777775'), operationLock: lock,
      adapter: {
        discover: async () => targets.slice(0, 1),
        start: async () => {
          effects += 1
          return { status: 'awaiting-review', snapshot_id: 'sha256:durable-target' }
        },
      },
      journal: { append: async event => {
        if (event.type === 'target-finished' && !failed) {
          failed = true
          throw new Error('journal unavailable')
        }
      } },
    })

    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()

    const completed = await registry.get(started.run_id)
    expect(await lock.inspect()).not.toMatchObject({ state: 'live' })
    expect(completed).toMatchObject({
      status: 'awaiting-review', target_results: [expect.objectContaining({
        target_key: 'source-a::26.08', status: 'awaiting-review', snapshot_id: 'sha256:durable-target',
        retry_eligible: false, resume_eligible: false,
      })],
      recovery: { resume_eligible: false, retry_eligible: false, resume_target_keys: [], retry_target_keys: [] },
    })
    await expect(registry.resume(started.run_id)).rejects.toMatchObject({ code: 'NO_ELIGIBLE_SYNC_TARGETS' })
    await expect(registry.retryFailed(started.run_id)).rejects.toMatchObject({ code: 'NO_ELIGIBLE_SYNC_TARGETS' })
    expect(effects).toBe(1)
  })

  it('releases a resume lease and leaves its unscheduled queued attempt recoverable after journal failure', async () => {
    const roots = freshRoots()
    const lock = createSyncOperationLock({ syncRoot: roots.syncRoot })
    let calls = 0
    const effects = []
    let failed = false
    const registry = await createSyncRunRegistry({
      roots, configured: targets.slice(0, 1), identity: identity('77777776'), operationLock: lock,
      adapter: {
        discover: async () => targets.slice(0, 1),
        start: async target => {
          calls += 1
          if (calls === 1) throw new Error('network lost')
          effects.push([target.run_id, target.target_key])
          return { status: 'awaiting-review', snapshot_id: 'sha256:recovered' }
        },
      },
      journal: { append: async event => {
        if (event.type === 'attempt-queued' && !failed) {
          failed = true
          throw new Error('journal unavailable')
        }
      } },
    })

    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()
    await expect(registry.resume(started.run_id)).rejects.toThrow('journal unavailable')

    const interrupted = await registry.get(started.run_id)
    expect(await lock.inspect()).not.toMatchObject({ state: 'live' })
    expect(interrupted).toMatchObject({
      run_id: started.run_id, status: 'interrupted',
      attempts: [
        expect.objectContaining({ mode: 'start', status: 'interrupted' }),
        expect.objectContaining({ mode: 'resume', status: 'interrupted', error: 'journal unavailable' }),
      ],
      recovery: { resume_eligible: true, retry_eligible: true, resume_target_keys: ['source-a::26.08'], retry_target_keys: ['source-a::26.08'] },
    })
    expect(calls).toBe(1)

    await registry.resume(started.run_id)
    await registry.waitForIdle()
    const recovered = await registry.get(started.run_id)
    expect(await lock.inspect()).not.toMatchObject({ state: 'live' })
    expect(recovered).toMatchObject({ run_id: started.run_id, targets: started.targets, status: 'awaiting-review' })
    expect(calls).toBe(2)
    expect(effects).toEqual([[started.run_id, 'source-a::26.08']])
  })

  it('terminalizes a durable unscheduled start after run-created journal failure without masking it', async () => {
    const roots = freshRoots()
    const lock = createSyncOperationLock({ syncRoot: roots.syncRoot })
    const runId = 'sync-release-20260804T000000123Z-77777777'
    const journalError = new Error('journal unavailable')
    const effects = []
    let failed = false
    const registry = await createSyncRunRegistry({
      roots, configured: targets.slice(0, 1), identity: () => runId, operationLock: lock,
      adapter: {
        discover: async () => targets.slice(0, 1),
        start: async target => {
          effects.push([target.run_id, target.target_key])
          return { status: 'awaiting-review', snapshot_id: 'sha256:recovered-start' }
        },
      },
      journal: { append: async event => {
        if (event.type === 'run-created' && !failed) {
          failed = true
          throw journalError
        }
      } },
    })

    await expect(registry.startScope({ scope: 'all-releases' })).rejects.toBe(journalError)

    const interrupted = await registry.get(runId)
    expect(await lock.inspect()).not.toMatchObject({ state: 'live' })
    expect(effects).toEqual([])
    expect(interrupted).toMatchObject({
      run_id: runId, status: 'interrupted',
      attempts: [expect.objectContaining({ mode: 'start', status: 'interrupted', error: 'journal unavailable' })],
      target_results: [expect.objectContaining({
        target_key: 'source-a::26.08', status: 'queued', resume_eligible: true, retry_eligible: false,
      })],
      recovery: { resume_eligible: true, retry_eligible: false, resume_target_keys: ['source-a::26.08'], retry_target_keys: [] },
    })

    await registry.resume(runId)
    await registry.waitForIdle()
    const recovered = await registry.get(runId)
    expect(await lock.inspect()).not.toMatchObject({ state: 'live' })
    expect(recovered).toMatchObject({ run_id: runId, targets: interrupted.targets, status: 'awaiting-review' })
    expect(recovered.recovery).toEqual({ resume_eligible: false, retry_eligible: false, resume_target_keys: [], retry_target_keys: [] })
    expect(effects).toEqual([[runId, 'source-a::26.08']])
  })

  it('abandons its empty reservation after pre-save serialization failure so Sync remains usable', async () => {
    const roots = freshRoots()
    const lock = createSyncOperationLock({ syncRoot: roots.syncRoot })
    const invalidId = 'sync-release-20260804T000000123Z-77777778'
    const validId = 'sync-release-20260804T000000123Z-77777779'
    const cyclic = { ...targets[0] }
    cyclic.metadata = cyclic
    const ids = [invalidId, validId]
    const effects = []
    let invalid = true
    const registry = await createSyncRunRegistry({
      roots, configured: targets.slice(0, 1), identity: () => ids.shift(), operationLock: lock,
      adapter: {
        discover: async () => invalid ? [cyclic] : targets.slice(0, 1),
        start: async target => {
          effects.push([target.run_id, target.target_key])
          return { status: 'awaiting-review' }
        },
      },
    })

    await expect(registry.startScope({ scope: 'all-releases' })).rejects.toThrow(/circular/i)
    invalid = false

    expect(await lock.inspect()).not.toMatchObject({ state: 'live' })
    expect(existsSync(join(roots.syncRoot, 'runs', invalidId))).toBe(false)
    await expect(registry.get(invalidId)).rejects.toThrow(`Unknown sync run "${invalidId}"`)
    expect(await registry.list()).toEqual([])
    expect((await registry.scanAll()).items).toEqual([expect.objectContaining({ target_key: 'source-a::26.08', state: 'changed' })])

    const started = await registry.startScope({ scope: 'all-releases' })
    await registry.waitForIdle()
    expect(await registry.get(started.run_id)).toMatchObject({ run_id: validId, status: 'awaiting-review' })
    expect(effects).toEqual([[validId, 'source-a::26.08']])
  })

  it('keeps a non-owned corrupt persisted run directory fail-closed', async () => {
    const roots = freshRoots()
    const runId = 'sync-release-20260804T000000123Z-77777780'
    const directory = join(roots.syncRoot, 'runs', runId)
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, 'run.json'), '{"schema_version":')
    const registry = await createSyncRunRegistry({
      roots, configured: targets.slice(0, 1), adapter: syncAdapter(async () => ({ status: 'awaiting-review' })),
    })

    await expect(registry.list()).rejects.toThrow(SyntaxError)
    await expect(registry.scanAll()).rejects.toThrow(SyntaxError)
    expect(readFileSync(join(directory, 'run.json'), 'utf8')).toBe('{"schema_version":')
  })

  it('discovers and freezes targets before creating the parent and releases before its terminal event', async () => {
    const order = []
    const registry = await createSyncRunRegistry({
      roots: freshRoots(), configured: targets, identity: identity('88888888'),
      adapter: {
        discover: async () => { order.push('discovered'); return targets },
        start: async () => ({ status: 'awaiting-review' }),
      },
      operationLock: { acquire: async () => ({ release: async () => { order.push('lease-released') } }) },
      journal: { append: async event => { order.push(event.type) } },
    })
    const started = await registry.startScope({ scope: 'all-releases' })
    expect(started.targets.every(Object.isFrozen)).toBe(true)
    expect(order.indexOf('discovered')).toBeLessThan(order.indexOf('run-created'))
    await registry.waitForIdle()
    expect(order.indexOf('lease-released')).toBeLessThan(order.indexOf('attempt-finished'))
  })
})

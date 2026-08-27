import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { advanceDispatchPoolOnDisk } from '../../lib/dispatch-control/advanceDispatchPoolCli.mjs'
import { resumeStagePools } from '../../lib/dispatch-control/stagePoolResume.mjs'
import { buildPreparedBatch, computeBatchHash } from '../../lib/batch/preparedBatch.mjs'
import { attemptResultPath, scenarioContainerDir } from '../../lib/unit-commit/unitContainer.mjs'
import { resolveCanonicalResult } from '../../lib/unit-commit/commitCanonicalResult.mjs'
import { SESSION_OWNER_DIR } from '../../lib/browser-session/sessionOwnerDir.mjs'
import { installTerminationEvidence } from './terminationLifecycleFixtures.mjs'
import './advanceDispatchPoolGlobalFence.suite.mjs'
import './dispatchAdvanceConcurrency.suite.mjs'

const RUNSTAGE = fileURLToPath(new URL('../../lib/pipeline/runStage.mjs', import.meta.url))

const now = '2026-08-25T10:00:00.000Z'

describe('advanceDispatchPoolOnDisk', () => {
  let runDir
  afterEach(() => { if (runDir) rmSync(runDir, { recursive: true, force: true }) })

  const seed = (request, event, { exactPath = true } = {}) => {
    runDir = mkdtempSync(join(realpathSync(tmpdir()), 'advance-pool-'))
    mkdirSync(join(runDir, 'batches'), { recursive: true })
    const outputPath = exactPath
      ? attemptResultPath(runDir, 'scenario', request.unit_id, request.generation)
      : request.output_path
    mkdirSync(dirname(outputPath), { recursive: true })
    const record = buildPreparedBatch({
      laneMode: 'parallel',
      sessionOwnerDir: request.sessionOwnerDir,
      requests: [{ ...request, output_path: outputPath, prompt: 'fixture prompt', scratch_dir: join(runDir, 'scratch') }],
    })
    writeFileSync(join(runDir, 'batches', 'prepared_batch.json'), JSON.stringify(record))
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify(event) + '\n')
    return outputPath
  }

  it('commits valid output then invokes the shared prepare/dispatch slot-fill path', async () => {
    const sessionOwnerDir = join(tmpdir(), `exact-parallel-owner-${Date.now()}`)
    const outputPath = seed(
      { unit_id: 'a', generation: 1, lane: 'qa-R-w1', unit: { id: 'a' }, sessionOwnerDir },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:30:00.000Z' },
    )
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'a', status: 'pass' }))
    const completedAt = new Date('2026-08-25T09:45:00.000Z')
    utimesSync(outputPath, completedAt, completedAt)
    const calls = []
    const commits = []
    const result = await advanceDispatchPoolOnDisk({
      runDir, observedAt: now, laneLimit: 2,
      sessionOwnerDir,
      commit: async (input) => { commits.push(input); calls.push(['commit', input.unitId]) },
      prepare: async () => { calls.push(['prepare']); return { record: { requests: [] } } },
      dispatch: async () => { calls.push(['dispatch']); return { manifest_path: null, dispatched: [] } },
    })

    expect(result.commits.map((entry) => entry.unit_id)).toEqual(['a'])
    expect(calls).toEqual([['commit', 'a'], ['prepare'], ['dispatch']])
    expect(commits[0]).toMatchObject({ outputPath, sessionOwnerDir })
  })

  it('defaults recovery to the prepared owner and rejects an explicit conflict before commit', async () => {
    const pinnedOwner = join(tmpdir(), `pinned-owner-${Date.now()}`)
    const outputPath = seed(
      { unit_id: 'a', generation: 1, lane: 'qa-R-w1', sessionOwnerDir: pinnedOwner },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:30:00.000Z' },
    )
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'a', status: 'pass' }))
    utimesSync(outputPath, new Date('2026-08-25T09:45:00.000Z'), new Date('2026-08-25T09:45:00.000Z'))
    const commit = vi.fn(async () => {})
    const prepare = vi.fn(async () => ({ record: { requests: [] } }))
    const dispatch = vi.fn(async () => ({ manifest_path: null, dispatched: [] }))

    await advanceDispatchPoolOnDisk({ runDir, observedAt: now, commit, prepare, dispatch })
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ sessionOwnerDir: pinnedOwner }))

    commit.mockClear()
    await expect(advanceDispatchPoolOnDisk({
      runDir, observedAt: now, sessionOwnerDir: SESSION_OWNER_DIR,
      commit, prepare, dispatch,
    })).rejects.toMatchObject({ code: 'SESSION_OWNER_CONFLICT' })
    expect(commit).not.toHaveBeenCalled()
  })

  it('CLI forwards --session-owner-dir and rejects a conflict with active prepared state', () => {
    const pinnedOwner = join(tmpdir(), `advance-cli-owner-${Date.now()}`)
    const conflictingOwner = join(tmpdir(), `advance-cli-conflict-${Date.now()}`)
    seed(
      { unit_id: 'a', generation: 1, lane: 'qa-R-w1', sessionOwnerDir: pinnedOwner },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:30:00.000Z' },
    )

    const result = spawnSync(process.execPath, [
      RUNSTAGE, 'advance-dispatch-pool', runDir, '--session-owner-dir', conflictingOwner,
    ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/SESSION_OWNER_CONFLICT/)
  })

  it('uses the controlled SESSION_OWNER_DIR default for an active historical record without owner metadata', async () => {
    const outputPath = seed(
      { unit_id: 'a', generation: 1, lane: 'qa-R-w1' },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:30:00.000Z' },
    )
    const path = join(runDir, 'batches', 'prepared_batch.json')
    const historical = JSON.parse(readFileSync(path, 'utf8'))
    delete historical.session_owner_dir
    historical.batch_hash = computeBatchHash(historical)
    writeFileSync(path, JSON.stringify(historical))
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'a', status: 'pass' }))
    utimesSync(outputPath, new Date('2026-08-25T09:45:00.000Z'), new Date('2026-08-25T09:45:00.000Z'))
    const commit = vi.fn(async () => {})

    await advanceDispatchPoolOnDisk({
      runDir, observedAt: now, commit,
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
    })

    expect(commit).toHaveBeenCalledWith(expect.objectContaining({
      sessionOwnerDir: SESSION_OWNER_DIR,
    }))
  })

  it('fails closed if an observed managed output disappears before the atomic commit', async () => {
    const outputPath = seed(
      { unit_id: 'a', generation: 1, lane: 'qa-R-w1', unit: { id: 'a' } },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:30:00.000Z' },
    )
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'a', status: 'pass' }))
    utimesSync(outputPath, new Date('2026-08-25T09:45:00.000Z'), new Date('2026-08-25T09:45:00.000Z'))
    const containerDir = scenarioContainerDir(runDir, 'a')
    writeFileSync(join(containerDir, 'result.json'), JSON.stringify({
      scenario_id: 'a', status: 'fail', observations: ['stale-canonical'],
    }))

    await expect(advanceDispatchPoolOnDisk({
      runDir, observedAt: now, laneLimit: 1,
      commit: async (input) => {
        if (input.outputPath) rmSync(input.outputPath, { force: true })
        await resolveCanonicalResult({ ...input, containerDir })
      },
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
    })).rejects.toMatchObject({ code: 'BOOKED_OUTPUT_MISSING' })

    expect(JSON.parse(readFileSync(join(containerDir, 'result.json'), 'utf8')).status).toBe('fail')
  })

  it('does not commit a managed retry result that predates its dispatch', async () => {
    const outputPath = seed(
      { unit_id: 'a', generation: 2, lane: 'qa-R-w1', unit: { id: 'a' } },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 2, timestamp: '2026-08-25T09:30:00.000Z' },
    )
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'a', status: 'pass' }))
    const generationOneCompletedAt = new Date('2026-08-25T09:20:00.000Z')
    utimesSync(outputPath, generationOneCompletedAt, generationOneCompletedAt)
    const commits = []

    const result = await advanceDispatchPoolOnDisk({
      runDir, observedAt: now, laneLimit: 1,
      commit: async (input) => { commits.push(input) },
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
    })

    expect(result.commits).toEqual([])
    expect(result.active.map((entry) => entry.unit_id)).toEqual(['a'])
    expect(commits).toEqual([])
  })

  it('cannot satisfy generation 2 with a late generation 1 attempt write', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'advance-generation-fence-'))
    const generationOnePath = join(runDir, 'scenarios', 'a', 'attempts', '1', 'result.json')
    const generationTwoPath = join(runDir, 'scenarios', 'a', 'attempts', '2', 'result.json')
    mkdirSync(join(runDir, 'batches'), { recursive: true })
    mkdirSync(join(runDir, 'scenarios', 'a', 'attempts', '1'), { recursive: true })
    writeFileSync(generationOnePath, JSON.stringify({ scenario_id: 'a', status: 'pass' }))
    utimesSync(generationOnePath, new Date('2026-08-25T09:40:00.000Z'), new Date('2026-08-25T09:40:00.000Z'))
    const record = buildPreparedBatch({
      laneMode: 'serial',
      requests: [{
        unit_id: 'a', generation: 2, lane: null, output_path: generationTwoPath,
        prompt: 'fixture prompt', scratch_dir: join(runDir, 'scratch'),
      }],
    })
    writeFileSync(join(runDir, 'batches', 'prepared_batch.json'), JSON.stringify(record))
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a',
      attempt: 2, timestamp: '2026-08-25T09:30:00.000Z',
    }) + '\n')
    const commits = []

    const result = await advanceDispatchPoolOnDisk({
      runDir, observedAt: now, laneLimit: 1,
      commit: async (input) => { commits.push(input) },
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
    })

    expect(result.commits).toEqual([])
    expect(result.active.map((entry) => entry.unit_id)).toEqual(['a'])
    expect(commits).toEqual([])
  })

  it('fails closed on an active v1 prepared record', async () => {
    seed(
      { unit_id: 'a', generation: 2, lane: null },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 2, timestamp: '2026-08-25T09:30:00.000Z' },
    )
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 2, timestamp: '2026-08-25T09:30:00.000Z' },
      { kind: 'scenario_end', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:40:00.000Z' },
    ].map((event) => JSON.stringify(event)).join('\n') + '\n')
    const path = join(runDir, 'batches', 'prepared_batch.json')
    const legacy = { ...JSON.parse(readFileSync(path, 'utf8')), layout_version: 1 }
    legacy.batch_hash = computeBatchHash(legacy)
    writeFileSync(path, JSON.stringify(legacy))

    const advanceObjectLifecycle = vi.fn(async () => ({ commits: [], retries: [], exhausted: [], active: [] }))
    const advanceV3Lifecycle = vi.fn(async () => ({ commits: [], retries: [], exhausted: [], active: [] }))

    await expect(advanceDispatchPoolOnDisk({
      runDir, observedAt: now,
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
      advanceObjectLifecycle, advanceV3Lifecycle,
    })).rejects.toMatchObject({ code: 'INVALID_PREPARED_BATCH' })
    expect(advanceObjectLifecycle).not.toHaveBeenCalled()
    expect(advanceV3Lifecycle).not.toHaveBeenCalled()
  })

  it('replaces a terminal v1 prepared record after advancing the other stage pools', async () => {
    seed(
      { unit_id: 'a', generation: 1, lane: null },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:30:00.000Z' },
    )
    const path = join(runDir, 'batches', 'prepared_batch.json')
    const legacy = { ...JSON.parse(readFileSync(path, 'utf8')), layout_version: 1 }
    legacy.batch_hash = computeBatchHash(legacy)
    writeFileSync(path, JSON.stringify(legacy))
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:30:00.000Z' },
      { kind: 'scenario_end', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:40:00.000Z' },
    ].map((event) => JSON.stringify(event)).join('\n') + '\n')
    const calls = []
    const fresh = buildPreparedBatch({ laneMode: 'serial', requests: [] })

    const result = await advanceDispatchPoolOnDisk({
      runDir, observedAt: now,
      advanceObjectLifecycle: async () => { calls.push('object'); return { commits: [], retries: [], exhausted: [], active: [] } },
      advanceV3Lifecycle: async () => { calls.push('v3'); return { commits: [], retries: [], exhausted: [], active: [] } },
      resumeStagePools: async () => { calls.push('resume'); return { handled: false } },
      prepare: async () => { calls.push('prepare'); return { record: fresh } },
      dispatch: async () => { calls.push('dispatch'); return { manifest_path: null, dispatched: [] } },
    })

    expect(calls).toEqual(['object', 'v3', 'resume', 'prepare', 'dispatch'])
    expect(result.prepared.layout_version).toBe(2)
  })

  it('rejects a hash-valid managed canonical path before observation or mutation', async () => {
    const canonicalPath = join(tmpdir(), `managed-canonical-${Date.now()}.json`)
    seed(
      { unit_id: 'a', generation: 1, lane: 'qa-R-w1', output_path: canonicalPath },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:30:00.000Z' },
      { exactPath: false },
    )
    writeFileSync(canonicalPath, JSON.stringify({ scenario_id: 'a', status: 'pass' }))
    const commit = vi.fn(async () => {})
    const prepare = vi.fn(async () => ({ record: { requests: [] } }))
    const dispatch = vi.fn(async () => ({ manifest_path: null, dispatched: [] }))
    const advanceObjectLifecycle = vi.fn(async () => ({ commits: [], retries: [], exhausted: [], active: [] }))
    const advanceV3Lifecycle = vi.fn(async () => ({ commits: [], retries: [], exhausted: [], active: [] }))
    const resumeStagePools = vi.fn(async () => ({ handled: false }))

    await expect(advanceDispatchPoolOnDisk({
      runDir, observedAt: now, commit, prepare, dispatch,
      advanceObjectLifecycle, advanceV3Lifecycle, resumeStagePools,
    })).rejects.toMatchObject({ code: 'MANAGED_OUTPUT_PATH_MISMATCH' })
    expect(advanceObjectLifecycle).not.toHaveBeenCalled()
    expect(advanceV3Lifecycle).not.toHaveBeenCalled()
    expect(resumeStagePools).not.toHaveBeenCalled()
    expect(commit).not.toHaveBeenCalled()
    expect(prepare).not.toHaveBeenCalled()
    expect(dispatch).not.toHaveBeenCalled()
    rmSync(canonicalPath, { force: true })
  })

  it('returns termination_required without any stall side effect when a binding is absent', async () => {
    const sessionOwnerDir = join(tmpdir(), `stalled-owner-${Date.now()}`)
    const outputPath = seed(
      { unit_id: 'a', generation: 1, lane: 'qa-R-w1', unit: { id: 'a' }, sessionOwnerDir },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1, timestamp: '2026-08-25T09:00:00.000Z' },
    )
    writeFileSync(outputPath, '{"status":')
    const old = new Date('2026-08-25T09:15:00.000Z')
    utimesSync(outputPath, old, old)
    const closed = []
    const prepared = []
    const dispatched = []
    const result = await advanceDispatchPoolOnDisk({
      runDir, observedAt: now, laneLimit: 1, sessionOwnerDir,
      close: async (input) => { closed.push(input); return { ok: true, gone: true } },
      prepare: async (input) => { prepared.push(input); return { record: { requests: [] } } },
      dispatch: async (input) => { dispatched.push(input); return { manifest_path: null, dispatched: [] } },
    })

    expect(result.termination_required).toHaveLength(1)
    expect(closed).toEqual([])
    expect(prepared).toEqual([])
    expect(dispatched).toEqual([])
    expect((await readEvents(runDir)).some((event) => event.kind === 'scenario_attempt_stalled' && event.attempt === 1)).toBe(false)
  })

  it('timestamps an attempt-3 synthetic result at the stall instant before commit', async () => {
    const outputPath = seed(
      { unit_id: 'a', generation: 3, lane: 'qa-R-w1', unit: { id: 'a' } },
      { kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 3, timestamp: '2026-08-25T09:00:00.000Z' },
    )
    writeFileSync(outputPath, '{"status":')
    const old = new Date('2026-08-25T09:15:00.000Z')
    utimesSync(outputPath, old, old)
    const preparedRecord = JSON.parse(readFileSync(join(runDir, 'batches', 'prepared_batch.json'), 'utf8'))
    await installTerminationEvidence(runDir, {
      ...preparedRecord.requests[0], unit_kind: 'scenario',
      manifest_path: join(runDir, 'spawn_manifest_exec_batch.json'), request_index: 0,
    })
    let committedMtime
    let committedOutputPath
    await advanceDispatchPoolOnDisk({
      runDir, observedAt: now, laneLimit: 1,
      close: async () => ({ ok: true, gone: true }),
      commit: async ({ generation, outputPath: bookedPath }) => {
        committedMtime = statSync(outputPath).mtime.toISOString()
        committedOutputPath = bookedPath
        expect(generation).toBe(3)
      },
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
    })

    expect(committedMtime).toBe(now)
    expect(committedOutputPath).toBe(outputPath)
  })

  it('routes an on-disk poll to Stage 5 and v3 even when no prepared batch exists', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'advance-stage-pools-'))
    const calls = []
    const result = await advanceDispatchPoolOnDisk({
      runDir, observedAt: now,
      advanceObjectLifecycle: async (input) => {
        calls.push(['object', input.runDir])
        return { commits: ['Obj-A'], retries: [], exhausted: [], active: [] }
      },
      advanceV3Lifecycle: async (input) => {
        calls.push(['v3', input.runDir])
        return { commits: [], retries: ['v3-a'], exhausted: [], active: [] }
      },
      resumeStagePools: async (input) => {
        calls.push(['resume', input.runDir])
        return { manifest_path: join(runDir, 'spawn_manifest_exec_v3-a.json') }
      },
      prepare: async () => { throw new Error('prepared-batch path must not run') },
    })

    expect(calls).toEqual([['object', runDir], ['v3', runDir], ['resume', runDir]])
    expect(result).toMatchObject({
      object_creation: { commits: ['Obj-A'] },
      execution_v3: { retries: ['v3-a'] },
      prepared: null, manifest_path: join(runDir, 'spawn_manifest_exec_v3-a.json'),
    })
  })

  it('resumes simultaneous Stage 5 and v3 actions in one deterministic poll', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'advance-simultaneous-pools-'))
    const objectManifest = join(runDir, 'spawn_manifest_objects.json')
    const v3Manifest = join(runDir, 'spawn_manifest_exec_v3-a.json')
    const calls = []
    const handlers = {
      objectCreation: async () => {
        calls.push('object_creation')
        throw { type: 'SpawnSignal', manifestPath: objectManifest }
      },
      executionV3: async () => {
        calls.push('execution_v3')
        throw { type: 'SpawnSignal', manifestPath: v3Manifest }
      },
    }

    const result = await advanceDispatchPoolOnDisk({
      runDir, observedAt: now,
      advanceObjectLifecycle: async () => ({ commits: [], retries: ['Obj-A'], exhausted: [], active: [] }),
      advanceV3Lifecycle: async () => ({ commits: [], retries: ['v3-a'], exhausted: [], active: [] }),
      resumeStagePools: (input) => resumeStagePools({ ...input, handlers }),
    })

    expect(calls).toEqual(['object_creation', 'execution_v3'])
    expect(result).toMatchObject({
      handled: true,
      manifest_path: objectManifest,
      manifest_paths: [objectManifest, v3Manifest],
      object_creation: { retries: ['Obj-A'] },
      execution_v3: { retries: ['v3-a'] },
    })
  })
})

describe('run.sh advance-dispatch-pool', () => {
  it('routes the direct verb and requires a runDir', () => {
    const runSh = fileURLToPath(new URL('../../run.sh', import.meta.url))
    const result = spawnSync('bash', [runSh, 'advance-dispatch-pool'], {
      encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS,
    })
    expect(result.status).not.toBe(0)
    expect(result.stderr).toMatch(/advance-dispatch-pool requires a runDir/)
  })
})

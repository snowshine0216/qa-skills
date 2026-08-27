import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { advanceObjectDispatchLifecycle } from '../../lib/dispatch-control/objectDispatchLifecycle.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { advanceV3DispatchLifecycle } from '../../lib/dispatch-control/v3DispatchLifecycle.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { installObjectsManifest, readObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { installTerminationEvidence, withDispatchIdentity } from './terminationLifecycleFixtures.mjs'
import './stageDispatchLifecycleClassic.suite.mjs'
import './executionDirectFence.suite.mjs'
import './kindSeparatedLifecycle.suite.mjs'
import './matrixExhaustion.suite.mjs'
import './resumeAdmissionKind.suite.mjs'
import './globalLaunchBoundaries.suite.mjs'
import './launchBoundaryConcurrency.suite.mjs'
import './markDispatchFence.suite.mjs'
import './durableTransitionRecovery.suite.mjs'

const dirs = []
const makeRunDir = () => {
  const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'stage-pool-'))
  dirs.push(runDir)
  return runDir
}
const start = (kind, id, attempt, timestamp, session) => ({
  kind, stage: kind === 'object_start' ? 'object_creation' : 'execution',
  id, [kind === 'object_start' ? 'object_name' : 'scenario_id']: id,
  attempt, timestamp, ...(session ? { session } : {}),
})
const writeEvents = (runDir, events) => writeFileSync(
  join(runDir, 'events.jsonl'), events.map((event) => JSON.stringify(event)).join('\n') + '\n',
)

afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('Stage 5 recorded output lifecycle', () => {
  it('commits a valid attempt-scoped strategy-object output without waiting for a child handle', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'objects', 'Obj-A', 'attempts', '1', 'result.json')
    mkdirSync(join(runDir, 'objects', 'Obj-A', 'attempts', '1'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: 'Obj-A', status: 'created' }))
    utimesSync(outputPath, new Date('2026-08-25T09:05:00Z'), new Date('2026-08-25T09:05:00Z'))
    writeEvents(runDir, [start('object_start', 'Obj-A', 1, '2026-08-25T09:00:00Z', 'qa-R-o1')])
    await recordStageDispatches(runDir, [{
      stage: 'object_creation', unit_kind: 'object', unit_id: 'Obj-A', generation: 1,
      output_path: outputPath, session: 'qa-R-o1', parallel: false,
    }])
    const commit = vi.fn(async () => {})

    const sessionOwnerDir = join(runDir, 'exact-object-owner')
    const result = await advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:06:00Z', commit, sessionOwnerDir,
    })

    expect(result.commits).toEqual(['Obj-A'])
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({
      runDir, kind: 'object', unitId: 'Obj-A', attempt: 1, generation: 1,
      parallel: true, outputPath, sessionOwnerDir,
    }))
  })

  it('rejects a managed strategy-object ledger record with a canonical output path', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'objects', 'Obj-A', 'result.json')
    mkdirSync(join(runDir, 'objects', 'Obj-A'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: 'Obj-A', status: 'created' }))
    writeEvents(runDir, [start('object_start', 'Obj-A', 1, '2026-08-25T09:00:00Z', 'qa-R-o1')])
    await recordStageDispatches(runDir, [{
      stage: 'object_creation', unit_kind: 'object', unit_id: 'Obj-A', generation: 1,
      output_path: outputPath, session: 'qa-R-o1', parallel: false,
    }])
    const close = vi.fn(async () => ({ ok: true, gone: true }))
    const commit = vi.fn(async () => {})

    await expect(advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:06:00Z', close, commit,
    })).rejects.toMatchObject({ code: 'MANAGED_OUTPUT_PATH_MISMATCH' })
    expect(close).not.toHaveBeenCalled()
    expect(commit).not.toHaveBeenCalled()
  })

  it('ignores a terminal strategy-object ledger record with a canonical output path', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'objects', 'Obj-A', 'result.json')
    writeEvents(runDir, [
      start('object_start', 'Obj-A', 1, '2026-08-25T09:00:00Z', 'qa-R-o1'),
      { kind: 'object_end', stage: 'object_creation', id: 'Obj-A', object_name: 'Obj-A', attempt: 1, timestamp: '2026-08-25T09:05:00Z' },
    ])
    await recordStageDispatches(runDir, [{
      stage: 'object_creation', unit_kind: 'object', unit_id: 'Obj-A', generation: 1,
      output_path: outputPath, session: 'qa-R-o1', parallel: false,
    }])
    const close = vi.fn(async () => ({ ok: true, gone: true }))
    const commit = vi.fn(async () => {})

    const result = await advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:06:00Z', close, commit,
    })

    expect(result).toEqual({ commits: [], retries: [], exhausted: [], active: [], termination_required: [] })
    expect(close).not.toHaveBeenCalled()
    expect(commit).not.toHaveBeenCalled()
  })

  it('uses target_path for a standalone success and never writes object meta', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'test-data', 'fixture.csv')
    mkdirSync(join(runDir, 'test-data'), { recursive: true })
    writeFileSync(outputPath, 'a\n1\n')
    utimesSync(outputPath, new Date('2026-08-25T09:05:00Z'), new Date('2026-08-25T09:05:00Z'))
    writeEvents(runDir, [start('object_start', 'fixture.csv', 1, '2026-08-25T09:00:00Z')])
    await recordStageDispatches(runDir, [{
      stage: 'object_creation', unit_kind: 'standalone', unit_id: 'fixture.csv', generation: 1,
      output_path: outputPath, session: null, parallel: true,
    }])
    const commit = vi.fn(async () => {})
    const updateStandalone = vi.fn(async () => {})

    await advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:06:00Z', commit, updateStandalone,
    })

    expect(commit).not.toHaveBeenCalled()
    expect(updateStandalone).toHaveBeenCalledWith(expect.objectContaining({
      unitId: 'fixture.csv', status: 'created', completedAt: '2026-08-25T09:05:00.000Z',
    }))
    expect(existsSync(join(runDir, 'objects', 'fixture.csv', 'meta.json'))).toBe(false)
    expect((await readEvents(runDir)).find((event) => event.kind === 'object_end')?.timestamp)
      .toBe('2026-08-25T09:05:00.000Z')
  })

  it('persists standalone success through the manifest-only production boundary', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'test-data', 'fixture.csv')
    mkdirSync(join(runDir, 'test-data'), { recursive: true })
    writeFileSync(outputPath, 'a\n1\n')
    utimesSync(outputPath, new Date('2026-08-25T09:05:00Z'), new Date('2026-08-25T09:05:00Z'))
    await installObjectsManifest(runDir, {
      standalone_files: [{ name: 'fixture.csv', target_path: 'test-data/fixture.csv', status: 'in_progress' }],
      strategy_objects: [],
    }, { expectedFormat: 'missing' })
    writeEvents(runDir, [start('object_start', 'fixture.csv', 1, '2026-08-25T09:00:00Z')])
    await recordStageDispatches(runDir, [{
      stage: 'object_creation', unit_kind: 'standalone', unit_id: 'fixture.csv', generation: 1,
      output_path: outputPath, result_path: 'test-data/fixture.csv', session: null, parallel: true,
    }])

    await advanceObjectDispatchLifecycle({ runDir, observedAt: '2026-08-25T09:06:00Z' })

    const manifest = await readObjectsManifest(runDir)
    expect(manifest.standalone_files[0]).toMatchObject({
      status: 'created', created: true, result_path: 'test-data/fixture.csv', attempts: 1,
    })
    expect(existsSync(join(runDir, 'objects', 'fixture.csv', 'meta.json'))).toBe(false)
  })

  it('keeps a stalled object active until exact termination evidence exists', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'objects', 'Obj-A', 'attempts', '1', 'result.json')
    mkdirSync(join(runDir, 'objects', 'Obj-A', 'attempts', '1'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: 'Obj-A', status: 'created' }))
    utimesSync(outputPath, new Date('2026-08-25T08:00:00Z'), new Date('2026-08-25T08:00:00Z'))
    writeEvents(runDir, [start('object_start', 'Obj-A', 1, '2026-08-25T09:00:00Z', 'qa-R-o1')])
    await recordStageDispatches(runDir, [{
      stage: 'object_creation', unit_kind: 'object', unit_id: 'Obj-A', generation: 1,
      output_path: outputPath, session: 'qa-R-o1', parallel: false,
    }])
    const close = vi.fn(async () => ({ ok: true, gone: true }))
    const commit = vi.fn(async () => {})

    const result = await advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:00Z', close, commit,
    })

    expect(result.retries).toEqual([])
    expect(result.active).toEqual(['Obj-A'])
    expect(result.termination_required).toEqual([
      expect.objectContaining({
        status: 'termination_required',
        identity: { kind: 'object', unit_id: 'Obj-A', generation: 1 },
      }),
    ])
    expect(close).not.toHaveBeenCalled()
    expect(commit).not.toHaveBeenCalled()
    expect((await readEvents(runDir)).some((event) =>
      event.kind === 'object_attempt_stalled' && event.attempt === 1)).toBe(false)
  })

  it('commits an exhausted strategy object but never writes JSON into a standalone target', async () => {
    const runDir = makeRunDir()
    const objectPath = join(runDir, 'objects', 'Obj-X', 'attempts', '3', 'result.json')
    const filePath = join(runDir, 'test-data', 'missing.csv')
    mkdirSync(join(runDir, 'objects', 'Obj-X', 'attempts', '3'), { recursive: true })
    writeEvents(runDir, [
      start('object_start', 'Obj-X', 3, '2026-08-25T09:00:00Z', 'qa-R-o1'),
      start('object_start', 'missing.csv', 3, '2026-08-25T09:00:00Z'),
    ])
    const objectRecord = await installTerminationEvidence(runDir, withDispatchIdentity({
      stage: 'object_creation', unit_kind: 'object', unit_id: 'Obj-X', generation: 3,
      output_path: objectPath, session: 'qa-R-o1', parallel: false,
    }))
    const standaloneRecord = await installTerminationEvidence(runDir, withDispatchIdentity({
      stage: 'object_creation', unit_kind: 'standalone', unit_id: 'missing.csv', generation: 3,
      output_path: filePath, session: null, parallel: true,
    }))
    await recordStageDispatches(runDir, [objectRecord, standaloneRecord])
    const close = vi.fn(async () => ({ ok: true, gone: true }))
    const commit = vi.fn(async () => {})
    const updateStandalone = vi.fn(async () => {})

    const result = await advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:00Z', close, commit, updateStandalone,
    })

    expect(result.exhausted).toEqual(['Obj-X', 'missing.csv'])
    expect(JSON.parse(readFileSync(objectPath, 'utf8'))).toMatchObject({
      object_name: 'Obj-X', status: 'blocked',
      status_reason: { code: 'RETRY_EXHAUSTED' },
    })
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'object', unitId: 'Obj-X', attempt: 3, outputPath: objectPath,
    }))
    expect(existsSync(filePath)).toBe(false)
    expect(updateStandalone).toHaveBeenCalledWith(expect.objectContaining({
      unitId: 'missing.csv', status: 'blocked',
      statusReason: { code: 'RETRY_EXHAUSTED', detail: expect.any(String) },
    }))
  })
})

describe('v3 attempt-output ownership', () => {
  it('promotes an exact serial attempt path even though the recorded lane mode is false', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'scenarios', 'v3-serial', 'attempts', '1', 'result.json')
    mkdirSync(join(runDir, 'scenarios', 'v3-serial', 'attempts', '1'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'v3-serial', status: 'pass' }))
    utimesSync(outputPath, new Date('2026-08-25T09:05:00Z'), new Date('2026-08-25T09:05:00Z'))
    writeEvents(runDir, [start('scenario_start', 'v3-serial', 1, '2026-08-25T09:00:00Z')])
    await recordStageDispatches(runDir, [{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'v3-serial', generation: 1,
      output_path: outputPath, session: 'qa-R', parallel: false,
    }])
    const commit = vi.fn(async () => {})

    const sessionOwnerDir = join(runDir, 'exact-v3-owner')
    await advanceV3DispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:06:00Z', commit, sessionOwnerDir,
    })

    expect(commit).toHaveBeenCalledWith(expect.objectContaining({
      unitId: 'v3-serial', generation: 1, parallel: true, outputPath, sessionOwnerDir,
    }))
  })

  it('rejects a v3 ledger record whose output merely contains an attempts segment', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'scenarios', 'wrong-unit', 'attempts', '1', 'result.json')
    mkdirSync(join(runDir, 'scenarios', 'wrong-unit', 'attempts', '1'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'v3-serial', status: 'pass' }))
    writeEvents(runDir, [start('scenario_start', 'v3-serial', 1, '2026-08-25T09:00:00Z')])
    await recordStageDispatches(runDir, [{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'v3-serial', generation: 1,
      output_path: outputPath, session: 'qa-R', parallel: false,
    }])
    const close = vi.fn(async () => ({ ok: true, gone: true }))
    const commit = vi.fn(async () => {})

    await expect(advanceV3DispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:06:00Z', close, commit,
    })).rejects.toMatchObject({ code: 'MANAGED_OUTPUT_PATH_MISMATCH' })
    expect(close).not.toHaveBeenCalled()
    expect(commit).not.toHaveBeenCalled()
  })

  it('ignores a terminal v3 ledger record with a canonical output path', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'scenarios', 'v3-serial', 'result.json')
    writeEvents(runDir, [
      start('scenario_start', 'v3-serial', 1, '2026-08-25T09:00:00Z'),
      { kind: 'scenario_end', stage: 'execution', id: 'v3-serial', scenario_id: 'v3-serial', attempt: 1, timestamp: '2026-08-25T09:05:00Z' },
    ])
    await recordStageDispatches(runDir, [{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'v3-serial', generation: 1,
      output_path: outputPath, session: 'qa-R', parallel: false,
    }])
    const close = vi.fn(async () => ({ ok: true, gone: true }))
    const commit = vi.fn(async () => {})

    const result = await advanceV3DispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:06:00Z', close, commit,
    })

    expect(result).toEqual({ commits: [], retries: [], exhausted: [], active: [], termination_required: [] })
    expect(close).not.toHaveBeenCalled()
    expect(commit).not.toHaveBeenCalled()
  })
})

describe('v3 Stage 6 recorded output lifecycle', () => {
  it('keeps a scenario active when a same-id object attempt ends', async () => {
    const runDir = makeRunDir()
    const objectPath = join(runDir, 'objects', 'shared-id', 'attempts', '1', 'result.json')
    const scenarioPath = join(runDir, 'scenarios', 'shared-id', 'attempts', '1', 'result.json')
    writeEvents(runDir, [
      start('object_start', 'shared-id', 1, '2026-08-25T09:00:00Z', 'qa-R-o1'),
      start('scenario_start', 'shared-id', 1, '2026-08-25T09:00:00Z'),
      { kind: 'object_end', stage: 'object_creation', id: 'shared-id', object_name: 'shared-id', attempt: 1, timestamp: '2026-08-25T09:01:00Z' },
    ])
    const scenarioRecord = await installTerminationEvidence(runDir, withDispatchIdentity({
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'shared-id', generation: 1,
      output_path: scenarioPath, session: 'qa-R-w1', parallel: true,
    }))
    await recordStageDispatches(runDir, [
      { stage: 'object_creation', unit_kind: 'object', unit_id: 'shared-id', generation: 1, output_path: objectPath, session: 'qa-R-o1', parallel: false },
      scenarioRecord,
    ])
    const close = vi.fn(async () => ({ ok: true, gone: true }))

    const objects = await advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:00Z', close, commit: vi.fn(),
    })
    const scenarios = await advanceV3DispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:00Z', close, commit: vi.fn(),
    })

    expect(objects).toMatchObject({ commits: [], retries: [], exhausted: [], active: [] })
    expect(scenarios.retries).toEqual(['shared-id'])
    expect(close).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledWith({ session: 'qa-R-w1' })
  })

  it('does not close or requeue a silent v3 child without exact termination evidence', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'scenarios', 'v3-a', 'attempts', '1', 'result.json')
    writeEvents(runDir, [start('scenario_start', 'v3-a', 1, '2026-08-25T09:00:00Z')])
    await recordStageDispatches(runDir, [{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'v3-a', generation: 1,
      output_path: outputPath, session: 'qa-R-w1', parallel: true,
    }])
    const close = vi.fn(async () => ({ ok: true, gone: true }))

    const result = await advanceV3DispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:00Z', close, commit: vi.fn(),
    })

    expect(result.retries).toEqual([])
    expect(result.termination_required).toHaveLength(1)
    expect(close).not.toHaveBeenCalled()
    expect((await readEvents(runDir)).some((event) =>
      event.kind === 'scenario_attempt_stalled' && event.attempt === 1)).toBe(false)
  })

  it('writes and commits blocked RETRY_EXHAUSTED on v3 attempt 3', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'scenarios', 'v3-x', 'attempts', '3', 'result.json')
    writeEvents(runDir, [start('scenario_start', 'v3-x', 3, '2026-08-25T09:00:00Z')])
    const record = await installTerminationEvidence(runDir, withDispatchIdentity({
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'v3-x', generation: 3,
      output_path: outputPath, session: 'qa-R-w2', parallel: true,
    }))
    await recordStageDispatches(runDir, [record])
    const commit = vi.fn(async () => {})

    const result = await advanceV3DispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:00Z',
      close: async () => ({ ok: true, gone: true }), commit,
    })

    expect(result.exhausted).toEqual(['v3-x'])
    expect(JSON.parse(readFileSync(outputPath, 'utf8'))).toMatchObject({
      scenario_id: 'v3-x', status: 'blocked', status_reason: { code: 'RETRY_EXHAUSTED' },
    })
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'scenario', unitId: 'v3-x', attempt: 3, generation: 3,
      parallel: true, outputPath,
    }))
  })
})

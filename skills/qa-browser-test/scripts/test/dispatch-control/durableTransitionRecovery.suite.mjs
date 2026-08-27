import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { advanceRecordedStageLifecycle } from '../../lib/dispatch-control/recordedStageLifecycle.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { advancePreparedPool } from '../../lib/dispatch-control/preparedPoolLifecycle.mjs'
import { installTerminationEvidence, withDispatchIdentity } from './terminationLifecycleFixtures.mjs'
import { acknowledgeTransitionOutcomes } from '../../lib/dispatch-control/dispatchTransitionRecovery.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const record = (runDir, generation = 1) => ({
  stage: 'object_creation', unit_kind: 'object', unit_id: 'Obj-A', generation,
  output_path: join(runDir, 'objects', 'Obj-A', 'attempts', String(generation), 'result.json'),
  session: 'qa-R-o1', dispatched_at: '2026-08-25T09:00:00.000Z',
})
const start = (generation = 1) => ({
  kind: 'object_start', stage: 'object_creation', id: 'Obj-A', object_name: 'Obj-A',
  attempt: generation, timestamp: '2026-08-25T09:00:00.000Z', session: 'qa-R-o1',
})
const events = (runDir) => readFileSync(join(runDir, 'events.jsonl'), 'utf8')
  .trim().split('\n').filter(Boolean).map(JSON.parse)
const confirmed = async () => ({ status: 'confirmed' })
const options = () => () => ({ validate: () => ({ ok: true }) })

describe('durable stalled transition recovery', () => {
  it('keeps a recorded retry fenced when the exact receipt exists but the session is not gone', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'recorded-close-failure-'))
    dirs.push(runDir)
    const exact = await installTerminationEvidence(runDir, withDispatchIdentity(record(runDir)))
    await appendEvent(runDir, start())
    const clearScreenshots = vi.fn()
    const onExhausted = vi.fn()
    const close = vi.fn(async () => ({ ok: false, gone: false }))

    await expect(advanceRecordedStageLifecycle({
      runDir, records: [exact], events: events(runDir),
      observedAt: '2026-08-25T09:45:02.000Z', observationOptions: options(),
      close, clearScreenshots,
      append: appendEvent, onValid: vi.fn(), onExhausted,
      sessionOwnerDir: join(runDir, 'owner'),
    })).rejects.toMatchObject({ code: 'SESSION_NOT_GONE', session: 'qa-R-o1' })

    expect(close).toHaveBeenCalledOnce()
    expect(clearScreenshots).not.toHaveBeenCalled()
    expect(onExhausted).not.toHaveBeenCalled()
    expect(events(runDir).some((event) => event.kind === 'object_attempt_stalled')).toBe(false)
  })

  it('keeps a prepared retry fenced when the exact receipt exists but the session is not gone', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'prepared-close-failure-'))
    dirs.push(runDir)
    const sessionOwnerDir = join(runDir, 'owner')
    const request = await installTerminationEvidence(runDir, withDispatchIdentity({
      unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
      output_path: join(runDir, 'scenarios', 'scenario-01', 'attempts', '1', 'result.json'),
      lane: 'qa-R-p1',
    }))
    await appendEvent(runDir, {
      kind: 'scenario_start', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
      attempt: 1, timestamp: '2026-08-25T09:00:00.000Z',
    })
    const clearScreenshots = vi.fn()
    const commit = vi.fn()
    const close = vi.fn(async () => ({ ok: false, gone: false }))

    await expect(advancePreparedPool({
      runDir, observedAt: '2026-08-25T09:45:02.000Z', laneLimit: 1,
      record: { lane_mode: 'serial', session_owner_dir: sessionOwnerDir, requests: [request] },
      close, commit,
      clearScreenshots, sessionOwnerDir,
    })).rejects.toMatchObject({ code: 'SESSION_NOT_GONE' })

    expect(close).toHaveBeenCalledOnce()
    expect(clearScreenshots).not.toHaveBeenCalled()
    expect(commit).not.toHaveBeenCalled()
    expect(events(runDir).some((event) => event.kind === 'scenario_attempt_stalled')).toBe(false)
  })

  it('resumes cleanup and retry without closing or appending stalled twice', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'stalled-recovery-'))
    dirs.push(runDir)
    await appendEvent(runDir, start())
    const close = vi.fn(async () => ({ ok: true, gone: true }))
    const clearScreenshots = vi.fn()
      .mockRejectedValueOnce(new Error('cleanup crash')).mockResolvedValue(undefined)
    const input = {
      runDir, records: [record(runDir)], observedAt: '2026-08-25T09:45:00.000Z',
      observationOptions: options(), close, clearScreenshots, append: appendEvent,
      onValid: vi.fn(), onExhausted: vi.fn(), terminationFence: confirmed,
      sessionOwnerDir: join(runDir, 'owner'),
    }

    await expect(advanceRecordedStageLifecycle({ ...input, events: events(runDir) }))
      .rejects.toThrow('cleanup crash')
    const recovered = await advanceRecordedStageLifecycle({ ...input, events: events(runDir) })

    expect(recovered.retries).toEqual(['Obj-A'])
    expect(close).toHaveBeenCalledTimes(1)
    expect(clearScreenshots).toHaveBeenCalledTimes(2)
    expect(events(runDir).filter((event) => event.kind === 'object_attempt_stalled')).toHaveLength(1)
  })

  it('recovers a prepared request after durable stall and cleanup crash', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'prepared-stalled-recovery-'))
    dirs.push(runDir)
    const request = await installTerminationEvidence(runDir, withDispatchIdentity({
      unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
      output_path: join(runDir, 'scenarios', 'scenario-01', 'attempts', '1', 'result.json'),
      lane: 'qa-R-p1',
    }))
    await appendEvent(runDir, {
      kind: 'scenario_start', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
      attempt: 1, timestamp: '2026-08-25T09:00:00.000Z',
    })
    const clearScreenshots = vi.fn()
      .mockRejectedValueOnce(new Error('prepared cleanup crash')).mockResolvedValue(undefined)
    const input = {
      runDir, observedAt: '2026-08-25T09:45:00.000Z', laneLimit: 1,
      record: { lane_mode: 'serial', session_owner_dir: join(runDir, 'owner'), requests: [request] },
      close: vi.fn(async () => ({ ok: true, gone: true })), commit: vi.fn(), clearScreenshots,
      sessionOwnerDir: join(runDir, 'owner'),
    }

    await expect(advancePreparedPool(input)).rejects.toThrow('prepared cleanup crash')
    const recovered = await advancePreparedPool(input)

    expect(recovered.retries).toEqual([{ unit_id: 'scenario-01', generation: 2 }])
    expect(recovered.launches).toEqual([expect.objectContaining({ unit_id: 'scenario-01', generation: 2 })])
    expect(input.close).toHaveBeenCalledTimes(1)
  })

  it('resumes attempt-three cleanup into exhaustion without generation four', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'exhausted-recovery-'))
    dirs.push(runDir)
    await appendEvent(runDir, start(3))
    const onExhausted = vi.fn()
    const clearScreenshots = vi.fn()
      .mockRejectedValueOnce(new Error('cleanup crash')).mockResolvedValue(undefined)
    const input = {
      runDir, records: [record(runDir, 3)], observedAt: '2026-08-25T09:45:00.000Z',
      observationOptions: options(), close: vi.fn(async () => ({ ok: true, gone: true })),
      clearScreenshots, append: appendEvent, onValid: vi.fn(), onExhausted,
      terminationFence: confirmed, sessionOwnerDir: join(runDir, 'owner'),
    }

    await expect(advanceRecordedStageLifecycle({ ...input, events: events(runDir) })).rejects.toThrow()
    const recovered = await advanceRecordedStageLifecycle({ ...input, events: events(runDir) })

    expect(recovered.exhausted).toEqual(['Obj-A'])
    expect(recovered.retries).toEqual([])
    expect(onExhausted).toHaveBeenCalledTimes(1)
  })

  it('recovers a durable valid end until slot release is acknowledged', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'valid-end-recovery-'))
    dirs.push(runDir)
    const exact = record(runDir)
    await appendEvent(runDir, start())
    const onValid = vi.fn(async () => {
      await appendEvent(runDir, {
        kind: 'object_end', stage: 'object_creation', id: 'Obj-A', object_name: 'Obj-A',
        attempt: 1, timestamp: '2026-08-25T09:06:00.000Z',
      })
      throw new Error('crash after durable end')
    })
    const input = {
      runDir, records: [exact], observedAt: '2026-08-25T09:06:00.000Z',
      observationOptions: () => ({ validate: () => ({ valid: true }) }),
      close: vi.fn(), clearScreenshots: vi.fn(), append: appendEvent,
      onValid, onExhausted: vi.fn(), sessionOwnerDir: join(runDir, 'owner'),
    }
    mkdirSync(dirname(exact.output_path), { recursive: true })
    writeFileSync(exact.output_path, JSON.stringify({ object_name: 'Obj-A', status: 'created' }))
    const completed = new Date('2026-08-25T09:05:00.000Z')
    utimesSync(exact.output_path, completed, completed)

    await expect(advanceRecordedStageLifecycle({ ...input, events: events(runDir) }))
      .rejects.toThrow('crash after durable end')
    const recovered = await advanceRecordedStageLifecycle({ ...input, events: events(runDir) })
    expect(recovered.commits).toEqual(['Obj-A'])
    await acknowledgeTransitionOutcomes(runDir, recovered)
    const settled = await advanceRecordedStageLifecycle({ ...input, events: events(runDir) })
    expect(settled.commits).toEqual([])
    expect(onValid).toHaveBeenCalledTimes(1)
  })
})

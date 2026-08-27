import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { advanceClassicDispatchLifecycle } from '../../lib/dispatch-control/v3DispatchLifecycle.mjs'
import { publishRuntimeTerminationReceipt } from '../../lib/dispatch-control/runtimeTerminationAdapter.mjs'
import { terminationRequestPath } from '../../lib/dispatch-control/runtimeTerminationContract.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { installRuntimeBinding, withDispatchIdentity } from './terminationLifecycleFixtures.mjs'

const dirs = []
const makeRunDir = () => {
  const value = mkdtempSync(join(realpathSync(tmpdir()), 'classic-termination-'))
  dirs.push(value)
  return value
}

afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('classic/manual Stage 6 termination lifecycle', () => {
  it('repeats one request without side effects, then retries only after its exact receipt', async () => {
    const runDir = makeRunDir()
    const sessionOwnerDir = join(runDir, 'owner')
    const outputPath = join(runDir, 'scenarios', 'classic-a', 'attempts', '1', 'result.json')
    const writeDir = join(sessionOwnerDir, '.playwright-cli', 'classic-a')
    mkdirSync(writeDir, { recursive: true })
    writeFileSync(join(writeDir, '001-before.png'), 'old')
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: 'classic-a', scenario_id: 'classic-a',
      attempt: 1, timestamp: '2026-08-25T09:00:00.000Z',
    }) + '\n')
    const record = withDispatchIdentity({
      stage: 'execution', unit_kind: 'scenario', unit_id: 'classic-a', generation: 1,
      output_path: outputPath, session: 'qa-R', parallel: false, session_owner_dir: sessionOwnerDir,
      manifest_path: join(runDir, 'spawn_manifest_exec_classic-a.json'), request_index: 0,
    })
    await recordStageDispatches(runDir, [record])
    const binding = await installRuntimeBinding(runDir, record)
    const close = vi.fn(async () => ({ ok: true, gone: true }))

    const first = await advanceClassicDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:00.000Z', close,
    })
    const requestPath = terminationRequestPath({
      runDir, kind: 'scenario', unitId: 'classic-a', generation: 1,
    })
    const requestBytes = readFileSync(requestPath, 'utf8')
    const second = await advanceClassicDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:30.000Z', close,
    })

    expect(first.termination_required).toEqual(second.termination_required)
    expect(readFileSync(requestPath, 'utf8')).toBe(requestBytes)
    expect(close).not.toHaveBeenCalled()
    expect(existsSync(join(writeDir, '001-before.png'))).toBe(true)
    expect((await readEvents(runDir)).some((event) => event.kind === 'scenario_attempt_stalled')).toBe(false)

    await publishRuntimeTerminationReceipt({
      runDir, identity: record.dispatch_identity, runtime: binding.runtime,
      taskHandle: binding.task_handle, outcome: 'terminated',
      terminatedAt: '2026-08-25T09:45:31.000Z',
    })
    const third = await advanceClassicDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:46:00.000Z', close,
    })

    expect(third.retries).toEqual(['classic-a'])
    expect(third.termination_required).toEqual([])
    expect(close).toHaveBeenCalledWith({ session: 'qa-R', sessionOwnerDir })
    expect(existsSync(join(writeDir, '001-before.png'))).toBe(false)
    expect((await readEvents(runDir)).some((event) => (
      event.kind === 'scenario_attempt_stalled' && event.attempt === 1
    ))).toBe(true)
  })

  it('does not admit a late valid output after the canonical termination request exists', async () => {
    const runDir = makeRunDir()
    const outputPath = join(runDir, 'scenarios', 'late-a', 'attempts', '1', 'result.json')
    const record = withDispatchIdentity({
      stage: 'execution', unit_kind: 'scenario', unit_id: 'late-a', generation: 1,
      output_path: outputPath, session: 'qa-R', parallel: false,
      manifest_path: join(runDir, 'spawn_manifest_exec_late-a.json'), request_index: 0,
    })
    await recordStageDispatches(runDir, [record])
    await installRuntimeBinding(runDir, record)
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: 'late-a', scenario_id: 'late-a',
      attempt: 1, timestamp: '2026-08-25T09:00:00.000Z',
    }) + '\n')
    await advanceClassicDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:00.000Z', close: vi.fn(), commit: vi.fn(),
    })
    mkdirSync(join(runDir, 'scenarios', 'late-a', 'attempts', '1'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'late-a', status: 'pass' }))
    const completedAt = new Date('2026-08-25T09:45:15.000Z')
    utimesSync(outputPath, completedAt, completedAt)
    const commit = vi.fn()
    const close = vi.fn()

    const result = await advanceClassicDispatchLifecycle({
      runDir, observedAt: '2026-08-25T09:45:30.000Z', close, commit,
    })

    expect(result.termination_required).toHaveLength(1)
    expect(result.commits).toEqual([])
    expect(commit).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
  })
})

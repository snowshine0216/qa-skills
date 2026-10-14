import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { advanceDispatchPoolOnDisk } from '../../lib/dispatch-control/advanceDispatchPoolCli.mjs'
import { withDispatchAdvanceLock } from '../../lib/dispatch-control/dispatchAdvanceLock.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import {
  publishRuntimeTerminationReceipt, publishRuntimeTerminationRequest,
} from '../../lib/dispatch-control/runtimeTerminationAdapter.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { installRuntimeBinding, withDispatchIdentity } from './terminationLifecycleFixtures.mjs'

const dirs = []
const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
const empty = () => ({ commits: [], retries: [], exhausted: [], active: [], termination_required: [] })

afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

async function stalledRun() {
  const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'lifecycle-effects-'))
  dirs.push(runDir)
  const owner = join(runDir, 'owner')
  const outputPath = join(runDir, 'scenarios', 'S-1', 'attempts', '1', 'result.json')
  mkdirSync(join(owner, '.playwright-cli', 'S-1'), { recursive: true })
  mkdirSync(join(runDir, 'scenarios', 'S-1', 'attempts', '1'), { recursive: true })
  writeFileSync(outputPath, '{"status":')
  const record = withDispatchIdentity({
    stage: 'execution', unit_kind: 'scenario', unit_id: 'S-1', generation: 1,
    output_path: outputPath, session: 'qa-R', session_owner_dir: owner,
    manifest_path: join(runDir, 'spawn_manifest.json'), request_index: 0,
  })
  await recordStageDispatches(runDir, [record])
  await appendEvent(runDir, { kind: 'scenario_start', stage: 'execution', id: 'S-1',
    scenario_id: 'S-1', attempt: 1, timestamp: '2026-09-22T00:00:00.000Z' })
  const binding = await installRuntimeBinding(runDir, record)
  await publishRuntimeTerminationRequest({
    runDir, identity: record.dispatch_identity, requestedAt: '2026-09-22T00:45:00.000Z',
  })
  await publishRuntimeTerminationReceipt({
    runDir, identity: record.dispatch_identity, runtime: binding.runtime,
    taskHandle: binding.task_handle, outcome: 'terminated',
    terminatedAt: '2026-09-22T00:45:01.000Z',
  })
  return { runDir }
}

describe('recorded lifecycle external effect split', () => {
  it('releases the dispatch lock while close is suspended', async () => {
    const { runDir } = await stalledRun()
    const closeEntered = deferred()
    const releaseClose = deferred()
    const close = vi.fn(async () => {
      closeEntered.resolve()
      await releaseClose.promise
      return { ok: true, gone: true }
    })
    const advancing = advanceDispatchPoolOnDisk({
      runDir, observedAt: '2026-09-22T00:46:00.000Z', close,
      resumeStagePools: async () => ({ handled: false, manifest_path: null }),
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
    })
    await closeEntered.promise
    let competingEntered = false
    const competing = withDispatchAdvanceLock(runDir, async () => { competingEntered = true })
    const enteredBeforeRelease = await Promise.race([
      competing.then(() => true),
      new Promise((resolve) => setTimeout(() => resolve(false), 30)),
    ])
    releaseClose.resolve()
    await Promise.all([advancing, competing])

    expect(enteredBeforeRelease).toBe(true)
    expect(competingEntered).toBe(true)
    expect(close).toHaveBeenCalledOnce()
  })

  it('publishes one replacement when two ticks race the same suspended close', async () => {
    const { runDir } = await stalledRun()
    const closeEntered = deferred()
    const releaseClose = deferred()
    const close = vi.fn(async () => {
      closeEntered.resolve()
      await releaseClose.promise
      return { ok: true, gone: true }
    })
    const resumeStagePools = vi.fn(async ({ executionClassic }) => executionClassic.retries.length
      ? { handled: true, manifest_path: join(runDir, 'replacement.json') }
      : { handled: false, manifest_path: null })
    const input = {
      runDir, observedAt: '2026-09-22T00:46:00.000Z', close, resumeStagePools,
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
    }
    const first = advanceDispatchPoolOnDisk(input)
    await closeEntered.promise
    const second = advanceDispatchPoolOnDisk(input)
    await new Promise((resolve) => setTimeout(resolve, 20))
    releaseClose.resolve()
    const outcomes = await Promise.all([first, second])
    expect(outcomes.filter((result) => result.manifest_path?.endsWith('replacement.json'))).toHaveLength(1)
  })

  it('rejects a close receipt when the recorded lease identity changes', async () => {
    const { runDir } = await stalledRun()
    const closeEntered = deferred()
    const releaseClose = deferred()
    const advancing = advanceDispatchPoolOnDisk({
      runDir, observedAt: '2026-09-22T00:46:00.000Z',
      close: async () => {
        closeEntered.resolve()
        await releaseClose.promise
        return { ok: true, gone: true }
      },
      resumeStagePools: async () => ({ handled: false, manifest_path: null }),
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
    })
    await closeEntered.promise
    const ledgerPath = join(runDir, 'dispatch', 'stage_pool_requests.json')
    const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8'))
    writeFileSync(ledgerPath, JSON.stringify(ledger.map((entry) => ({
      ...entry, session: 'qa-reassigned',
    }))))
    releaseClose.resolve()

    const result = await advancing
    expect(result.execution_classic.retries).toEqual([])
    expect(result.manifest_path).toBeNull()
  })

  it('rejects a suspended-close receipt after the source cursor changes and recomputes once', async () => {
    const { runDir } = await stalledRun()
    const closeEntered = deferred()
    const releaseClose = deferred()
    const resumeStagePools = vi.fn(async ({ executionClassic }) => executionClassic.retries.length
      ? { handled: true, manifest_path: join(runDir, 'replacement.json') }
      : { handled: false, manifest_path: null })
    const input = {
      runDir, observedAt: '2026-09-22T00:46:00.000Z', resumeStagePools,
      close: async () => {
        closeEntered.resolve()
        await releaseClose.promise
        return { ok: true, gone: true }
      },
      prepare: async () => ({ record: { requests: [] } }),
      dispatch: async () => ({ manifest_path: null, dispatched: [] }),
    }
    const first = advanceDispatchPoolOnDisk(input)
    await closeEntered.promise
    await appendEvent(runDir, { kind: 'control_tick', stage: 'execution',
      id: 'unrelated', timestamp: '2026-09-22T00:45:30.000Z' })
    releaseClose.resolve()
    expect((await first).manifest_path).toBeNull()

    const second = await advanceDispatchPoolOnDisk({ ...input,
      close: async () => ({ ok: true, gone: true }) })
    expect(second.manifest_path).toBe(join(runDir, 'replacement.json'))
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.filter((event) => event.kind === 'scenario_attempt_stalled')).toHaveLength(1)
  })
})

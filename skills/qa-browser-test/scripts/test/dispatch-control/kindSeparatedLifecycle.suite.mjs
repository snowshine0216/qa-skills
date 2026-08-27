import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  activeStageDispatchRecords,
  addLifecycleTransition,
} from '../../lib/dispatch-control/recordedStageLifecycle.mjs'
import { advanceObjectDispatchLifecycle } from '../../lib/dispatch-control/objectDispatchLifecycle.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'
import { installRuntimeBinding, withDispatchIdentity } from './terminationLifecycleFixtures.mjs'
import {
  readRuntimeBinding, readTerminationRequest, recordTerminationReceipt,
} from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('object and standalone_file lifecycle coordinates', () => {
  it('adds a transition without mutating the caller-owned lifecycle outcome', () => {
    const outcome = Object.freeze({
      commits: Object.freeze([]), retries: Object.freeze([]), exhausted: Object.freeze([]),
      active: Object.freeze([]), termination_required: Object.freeze([]),
      transition_coordinates: Object.freeze([]),
    })
    const next = addLifecycleTransition(outcome, 'retries', {
      stage: 'object_creation', unit_kind: 'object', unit_id: 'Obj-A', generation: 1,
    })

    expect(next.retries).toEqual(['Obj-A'])
    expect(next.transition_coordinates).toEqual([expect.objectContaining({ unit_id: 'Obj-A' })])
    expect(outcome.retries).toEqual([])
    expect(outcome.transition_coordinates).toEqual([])
  })

  it('a standalone terminal event cannot retire a same-name active object', () => {
    const shared = { stage: 'object_creation', unit_id: 'shared.csv', generation: 1 }
    const records = [
      { ...shared, unit_kind: 'object' },
      { ...shared, unit_kind: 'standalone' },
    ]
    const events = [
      { kind: 'object_start', stage: 'object_creation', unit_kind: 'object', id: 'shared.csv', object_name: 'shared.csv', attempt: 1 },
      { kind: 'object_start', stage: 'object_creation', unit_kind: 'standalone_file', id: 'shared.csv', object_name: 'shared.csv', attempt: 1 },
      { kind: 'object_end', stage: 'object_creation', unit_kind: 'standalone_file', id: 'shared.csv', object_name: 'shared.csv', attempt: 1 },
    ]

    expect(activeStageDispatchRecords(records, events)).toEqual([
      expect.objectContaining({ unit_kind: 'object', unit_id: 'shared.csv' }),
    ])
  })

  it('same-name object commits while standalone termination cannot clear object staging', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'kind-lifecycle-'))
    const owner = mkdtempSync(join(realpathSync(tmpdir()), 'kind-owner-'))
    dirs.push(runDir, owner)
    const unitId = 'shared.csv'
    const objectPath = attemptResultPath(runDir, 'object', unitId, 1)
    const standalonePath = join(runDir, 'standalone', unitId, 'attempts', '1', 'result.json')
    const screenshot = join(owner, '.playwright-cli', unitId, '001-object.png')
    mkdirSync(dirname(objectPath), { recursive: true })
    mkdirSync(dirname(screenshot), { recursive: true })
    writeFileSync(objectPath, JSON.stringify({ object_name: unitId, status: 'created' }))
    writeFileSync(screenshot, 'png')
    utimesSync(objectPath, new Date('2026-08-25T09:01:00Z'), new Date('2026-08-25T09:01:00Z'))
    const objectRecord = {
      stage: 'object_creation', unit_kind: 'object', unit_id: unitId, generation: 1,
      output_path: objectPath, session_owner_dir: owner, parallel: false,
    }
    const standaloneRecord = withDispatchIdentity({
      stage: 'object_creation', unit_kind: 'standalone', unit_id: unitId, generation: 1,
      output_path: standalonePath, parallel: false,
    })
    await installRuntimeBinding(runDir, standaloneRecord)
    await recordStageDispatches(runDir, [objectRecord, standaloneRecord])
    await appendEvent(runDir, { kind: 'object_start', stage: 'object_creation', unit_kind: 'object',
      id: unitId, object_name: unitId, attempt: 1, timestamp: '2026-08-25T09:00:00Z' })
    await appendEvent(runDir, { kind: 'object_start', stage: 'object_creation', unit_kind: 'standalone_file',
      id: unitId, object_name: unitId, attempt: 1, timestamp: '2026-08-25T09:00:00Z' })
    const commit = vi.fn(async () => appendEvent(runDir, {
      kind: 'object_end', stage: 'object_creation', unit_kind: 'object', id: unitId,
      object_name: unitId, attempt: 1, status: 'created', timestamp: '2026-08-25T10:00:00Z',
    }))

    const first = await advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T10:00:00Z', commit,
      updateStandalone: vi.fn(), sessionOwnerDir: owner,
    })

    expect(first.commits).toEqual([unitId])
    expect(first.termination_required).toHaveLength(1)
    expect(existsSync(screenshot)).toBe(true)
    const identity = standaloneRecord.dispatch_identity
    const binding = await readRuntimeBinding({ runDir, identity })
    const { request } = await readTerminationRequest({ runDir, identity })
    await recordTerminationReceipt({
      runDir, identity, binding, terminationRequest: request,
      runtime: binding.runtime, taskHandle: binding.task_handle,
      outcome: 'terminated', terminatedAt: '2026-08-25T10:00:01.000Z',
    })

    const second = await advanceObjectDispatchLifecycle({
      runDir, observedAt: '2026-08-25T10:01:00Z', commit,
      updateStandalone: vi.fn(), sessionOwnerDir: owner,
    })

    expect(second.retries).toEqual([unitId])
    expect(commit).toHaveBeenCalledOnce()
    expect(existsSync(screenshot)).toBe(true)
  })
})

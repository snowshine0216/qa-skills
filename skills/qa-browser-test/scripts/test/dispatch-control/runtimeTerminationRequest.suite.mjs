import { describe, expect, it } from 'vitest'
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import {
  runtimeBindingPath, terminationRequestPath,
} from '../../lib/dispatch-control/runtimeTerminationContract.mjs'
import {
  ensureTerminationRequest, readRuntimeBinding, recordRuntimeBinding,
} from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'
import { bindingInput, identity, requestedTermination, temporaryRunDir } from './runtimeTerminationFixtures.mjs'

describe('termination request ledger', () => {
  it('creates canonical request bytes once and retains the first timestamp', async () => {
    const runDir = temporaryRunDir()
    await recordRuntimeBinding(bindingInput(runDir))
    const binding = await readRuntimeBinding({ runDir, identity: identity() })
    const first = await ensureTerminationRequest({
      runDir, identity: identity(), binding, requestedAt: '2026-08-26T01:47:04.000Z',
    })
    const second = await ensureTerminationRequest({
      runDir, identity: identity(), binding, requestedAt: '2026-08-26T02:00:00.000Z',
    })
    expect(second).toEqual({ ...first, created: false })
    expect(first.termination_request_digest)
      .toBe('ab9c62e3ed040d9820e7a1b893c2719b90df2a857bd16244212a413f51c35d9b')
    expect(readFileSync(first.path, 'utf8')).toBe(canonicalLeanJson(first.request))
    expect(Object.isFrozen(first.request)).toBe(true)
  })

  it('rejects noncanonical requestedAt forms', async () => {
    const runDir = temporaryRunDir()
    await recordRuntimeBinding(bindingInput(runDir))
    const binding = await readRuntimeBinding({ runDir, identity: identity() })
    await expect(ensureTerminationRequest({
      runDir, identity: identity(), binding, requestedAt: '2026-08-26T09:47:04.000+08:00',
    })).rejects.toMatchObject({ code: 'RUNTIME_TIMESTAMP_INVALID' })
  })

  it('requires the canonical binding before creating a request', async () => {
    const runDir = temporaryRunDir()
    await recordRuntimeBinding(bindingInput(runDir))
    const binding = await readRuntimeBinding({ runDir, identity: identity() })
    unlinkSync(runtimeBindingPath({ runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2 }))
    await expect(ensureTerminationRequest({
      runDir, identity: identity(), binding, requestedAt: '2026-08-26T01:47:04.000Z',
    })).rejects.toMatchObject({ code: 'RUNTIME_BINDING_REQUIRED' })
  })

  it('requires supplied binding bytes to equal the canonical binding', async () => {
    const runDir = temporaryRunDir()
    await recordRuntimeBinding(bindingInput(runDir))
    const binding = await readRuntimeBinding({ runDir, identity: identity() })
    await expect(ensureTerminationRequest({
      runDir, identity: identity(), binding: { ...binding, task_handle: 'task-other' },
      requestedAt: '2026-08-26T01:47:04.000Z',
    })).rejects.toMatchObject({ code: 'RUNTIME_BINDING_INVALID' })
  })

  it('rejects a rewritten canonical binding before returning an existing request', async () => {
    const runDir = temporaryRunDir()
    const { binding } = await requestedTermination(runDir)
    const path = runtimeBindingPath({ runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2 })
    const persisted = JSON.parse(readFileSync(path, 'utf8'))
    writeFileSync(path, canonicalLeanJson({ ...persisted, task_handle: 'task-other' }))
    await expect(ensureTerminationRequest({
      runDir, identity: identity(), binding, requestedAt: '2026-08-26T02:00:00.000Z',
    })).rejects.toMatchObject({ code: 'RUNTIME_BINDING_INVALID' })
  })

  it('rejects a conflicting persisted request instead of rewriting it', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    const path = terminationRequestPath({ runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2 })
    writeFileSync(path, canonicalLeanJson({ ...request, task_handle: 'replayed-task' }))
    await expect(ensureTerminationRequest({
      runDir, identity: identity(), binding, requestedAt: '2026-08-26T02:00:00.000Z',
    })).rejects.toMatchObject({ code: 'TERMINATION_REQUEST_INVALID' })
  })
})

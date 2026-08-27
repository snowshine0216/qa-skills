import { describe, expect, it } from 'vitest'
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import {
  runtimeBindingPath, terminationReceiptPath, terminationRequestPath,
} from '../../lib/dispatch-control/runtimeTerminationContract.mjs'
import { validateTerminationReceipt } from '../../lib/dispatch-control/runtimeTerminationReceipt.mjs'
import {
  readTerminationConfirmation, recordTerminationReceipt,
} from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'
import { identity, requestedTermination, temporaryRunDir } from './runtimeTerminationFixtures.mjs'

const receiptInput = (runDir, binding, request, change = {}) => ({
  runDir, identity: identity(), binding, terminationRequest: request,
  runtime: 'codex', taskHandle: 'task-7f58f39b', outcome: 'terminated',
  terminatedAt: '2026-08-26T01:47:05.000Z', ...change,
})

describe('termination receipt ledger', () => {
  it('creates one behavioral parent-authored receipt and returns exact confirmation', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    const input = receiptInput(runDir, binding, request)
    const confirmation = await recordTerminationReceipt(input)
    expect(confirmation).toEqual({
      confirmed: true, ...identity(), runtime: 'codex', task_handle: 'task-7f58f39b',
      terminated_at: '2026-08-26T01:47:05.000Z',
      receipt_digest: '8771a291d1e3f67aa0adfa1a29df64b73ce5f4db08d2bda17e97707fffa5f8c9',
    })
    await expect(readTerminationConfirmation({
      runDir, identity: identity(), binding, terminationRequest: request,
    })).resolves.toEqual(confirmation)
    await expect(recordTerminationReceipt(input)).rejects.toMatchObject({ code: 'EEXIST' })
  })

  it('requires canonical binding before receipt publication', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    unlinkSync(runtimeBindingPath({ runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2 }))
    await expect(recordTerminationReceipt(receiptInput(runDir, binding, request)))
      .rejects.toMatchObject({ code: 'RUNTIME_BINDING_REQUIRED' })
  })

  it('requires supplied binding to match canonical binding before receipt publication', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    await expect(recordTerminationReceipt(receiptInput(
      runDir, { ...binding, task_handle: 'task-other' }, request,
    ))).rejects.toMatchObject({ code: 'RUNTIME_BINDING_INVALID' })
  })

  it('re-reads the exact canonical request before receipt publication', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    const path = terminationRequestPath({ runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2 })
    writeFileSync(path, canonicalLeanJson({ ...request, requested_at: '2026-08-26T01:47:04.500Z' }))
    await expect(recordTerminationReceipt(receiptInput(runDir, binding, request)))
      .rejects.toMatchObject({ code: 'TERMINATION_REQUEST_INVALID' })
  })

  it('rejects noncanonical terminatedAt forms', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    await expect(recordTerminationReceipt(receiptInput(runDir, binding, request, {
      terminatedAt: '2026-08-26T09:47:05.000+08:00',
    }))).rejects.toMatchObject({ code: 'RUNTIME_TIMESTAMP_INVALID' })
  })

  it.each([
    ['malformed', null], ['wrong kind', { kind: 'object' }],
    ['wrong unit', { unit_id: 'scenario-18' }], ['prior generation', { generation: 1 }],
    ['wrong dispatch', { dispatch_digest: '0'.repeat(64) }],
    ['wrong request', { request_digest: 'b'.repeat(64) }], ['wrong runtime', { runtime: 'grok' }],
    ['wrong handle', { task_handle: 'task-other' }],
    ['wrong request digest', { termination_request_digest: '0'.repeat(64) }],
    ['child claim', { authored_by: 'child' }], ['nonterminal', { outcome: 'stopping' }],
    ['pre-request', { terminated_at: '2026-08-26T01:47:03.999Z' }], ['extra', { note: 'x' }],
  ])('rejects %s receipt evidence', async (_label, change) => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    const valid = {
      schema_version: 1, authored_by: 'parent', ...identity(), runtime: 'codex',
      task_handle: 'task-7f58f39b',
      termination_request_digest: 'ab9c62e3ed040d9820e7a1b893c2719b90df2a857bd16244212a413f51c35d9b',
      outcome: 'terminated', terminated_at: '2026-08-26T01:47:05.000Z',
    }
    expect(() => validateTerminationReceipt({
      binding, terminationRequest: request, receipt: change === null ? null : { ...valid, ...change },
    })).toThrow(/TERMINATION_RECEIPT_INVALID/)
  })

  it('re-reads binding before confirming a persisted receipt', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    const input = { runDir, identity: identity(), binding, terminationRequest: request }
    await recordTerminationReceipt(receiptInput(runDir, binding, request))
    const path = runtimeBindingPath({ runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2 })
    writeFileSync(path, canonicalLeanJson({
      ...JSON.parse(readFileSync(path, 'utf8')), task_handle: 'task-other',
    }))
    await expect(readTerminationConfirmation(input))
      .rejects.toMatchObject({ code: 'RUNTIME_BINDING_INVALID' })
  })

  it('re-reads request before confirming a persisted receipt', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    const input = { runDir, identity: identity(), binding, terminationRequest: request }
    await recordTerminationReceipt(receiptInput(runDir, binding, request))
    const path = terminationRequestPath({
      runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2,
    })
    writeFileSync(path, canonicalLeanJson({ ...request, requested_at: '2026-08-26T01:47:04.500Z' }))
    await expect(readTerminationConfirmation(input))
      .rejects.toMatchObject({ code: 'TERMINATION_REQUEST_INVALID' })
  })

  it('rejects missing and malformed persisted receipt bytes', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    const input = { runDir, identity: identity(), binding, terminationRequest: request }
    await expect(readTerminationConfirmation(input))
      .rejects.toMatchObject({ code: 'TERMINATION_RECEIPT_REQUIRED' })
    await recordTerminationReceipt(receiptInput(runDir, binding, request))
    const path = terminationReceiptPath({ runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2 })
    writeFileSync(path, '{ not-json')
    await expect(readTerminationConfirmation(input))
      .rejects.toMatchObject({ code: 'TERMINATION_RECEIPT_INVALID' })
  })
})

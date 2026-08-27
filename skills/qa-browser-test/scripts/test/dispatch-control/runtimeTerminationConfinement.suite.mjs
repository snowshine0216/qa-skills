import { describe, expect, it } from 'vitest'
import { dirname, join } from 'node:path'
import { symlinkSync, unlinkSync } from 'node:fs'
import {
  runtimeBindingPath, terminationReceiptPath, terminationRequestPath,
} from '../../lib/dispatch-control/runtimeTerminationContract.mjs'
import {
  ensureTerminationRequest, readRuntimeBinding, readTerminationConfirmation,
  recordRuntimeBinding, recordTerminationReceipt,
} from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'
import {
  bindingInput, ensureParent, identity, requestedTermination, temporaryEscapeDir, temporaryRunDir,
} from './runtimeTerminationFixtures.mjs'

const coords = (runDir) => ({ runDir, kind: 'scenario', unitId: 'scenario-17', generation: 2 })
const receiptInput = (runDir, binding, request) => ({
  runDir, identity: identity(), binding, terminationRequest: request,
  runtime: 'codex', taskHandle: 'task-7f58f39b', outcome: 'terminated',
  terminatedAt: '2026-08-26T01:47:05.000Z',
})

function linkCollection(runDir, name) {
  const escape = temporaryEscapeDir()
  ensureParent(join(runDir, 'dispatch'))
  symlinkSync(escape, join(runDir, 'dispatch', name), 'dir')
}

describe('termination record symlink confinement', () => {
  it('rejects a runtime-binding collection symlink before record', async () => {
    const runDir = temporaryRunDir()
    linkCollection(runDir, 'runtime-bindings')
    await expect(recordRuntimeBinding(bindingInput(runDir)))
      .rejects.toMatchObject({ code: 'RUNTIME_BINDING_INVALID' })
  })

  it('rejects a termination-request collection symlink before record', async () => {
    const runDir = temporaryRunDir()
    await recordRuntimeBinding(bindingInput(runDir))
    const binding = await readRuntimeBinding({ runDir, identity: identity() })
    linkCollection(runDir, 'termination-requests')
    await expect(ensureTerminationRequest({
      runDir, identity: identity(), binding, requestedAt: '2026-08-26T01:47:04.000Z',
    })).rejects.toMatchObject({ code: 'TERMINATION_REQUEST_INVALID' })
  })

  it('rejects a termination-receipt collection symlink before record', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    linkCollection(runDir, 'termination-receipts')
    await expect(recordTerminationReceipt(receiptInput(runDir, binding, request)))
      .rejects.toMatchObject({ code: 'TERMINATION_RECEIPT_INVALID' })
  })
})

describe('termination record symlink confinement on reads', () => {
  it('rejects a runtime-binding file symlink before read', async () => {
    const runDir = temporaryRunDir()
    const path = runtimeBindingPath(coords(runDir))
    ensureParent(dirname(path))
    symlinkSync(join(temporaryEscapeDir(), 'binding.json'), path)
    await expect(readRuntimeBinding({ runDir, identity: identity() }))
      .rejects.toMatchObject({ code: 'RUNTIME_BINDING_INVALID' })
  })

  it('rejects a termination-request file symlink before receipt record', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    const path = terminationRequestPath(coords(runDir))
    unlinkSync(path)
    symlinkSync(join(temporaryEscapeDir(), 'request.json'), path)
    await expect(recordTerminationReceipt(receiptInput(runDir, binding, request)))
      .rejects.toMatchObject({ code: 'TERMINATION_REQUEST_INVALID' })
  })

  it('rejects a termination-receipt file symlink before confirmation read', async () => {
    const runDir = temporaryRunDir()
    const { binding, request } = await requestedTermination(runDir)
    await recordTerminationReceipt(receiptInput(runDir, binding, request))
    const path = terminationReceiptPath(coords(runDir))
    unlinkSync(path)
    symlinkSync(join(temporaryEscapeDir(), 'receipt.json'), path)
    await expect(readTerminationConfirmation({
      runDir, identity: identity(), binding, terminationRequest: request,
    })).rejects.toMatchObject({ code: 'TERMINATION_RECEIPT_INVALID' })
  })
})

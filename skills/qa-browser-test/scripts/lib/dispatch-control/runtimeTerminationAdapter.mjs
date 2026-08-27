import { readFile } from 'node:fs/promises'
import { validateDispatchIdentity } from './dispatchAttemptIdentity.mjs'
import { validateStampedDispatchAttempt } from './dispatchRequestIdentity.mjs'
import {
  ensureTerminationRequest,
  readRuntimeBinding,
  readTerminationRequest,
  recordRuntimeBinding,
  recordTerminationReceipt,
} from './runtimeTerminationLedger.mjs'
import { underDispatchAdvanceLock } from './dispatchAdvanceLock.mjs'

function adapterError(code, message) {
  const error = new Error(`${code}: ${message}`)
  error.code = code
  return error
}

export async function readManifestDispatchIdentity({ manifestPath, requestIndex }) {
  if (!Number.isInteger(requestIndex) || requestIndex < 0) {
    throw adapterError('RUNTIME_BINDING_INVALID', 'requestIndex must be a nonnegative integer')
  }
  let manifest
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch (error) {
    throw adapterError('RUNTIME_BINDING_INVALID', `cannot read spawn manifest: ${error.message}`)
  }
  const request = manifest?.requests?.[requestIndex]
  if (!request) throw adapterError('RUNTIME_BINDING_INVALID', 'requestIndex is absent from manifest')
  return validateStampedDispatchAttempt(request)
}

function assertIdentity(expected, actual) {
  const exactExpected = validateDispatchIdentity(expected)
  const exactActual = validateDispatchIdentity(actual)
  if (exactExpected.dispatch_digest !== exactActual.dispatch_digest) {
    throw adapterError('RUNTIME_BINDING_INVALID', 'manifest identity differs from supplied identity')
  }
  return exactActual
}

export async function publishRuntimeBinding(input) {
  const manifestIdentity = await readManifestDispatchIdentity(input)
  if (!input.identity) {
    throw adapterError('RUNTIME_BINDING_INVALID', 'pre-spawn dispatch identity is required')
  }
  const identity = assertIdentity(input.identity, manifestIdentity)
  const path = await recordRuntimeBinding({ ...input, identity })
  return Object.freeze({ path, identity })
}

export function publishRuntimeTerminationRequest({
  runDir, identity, requestedAt, dispatchAdvanceClaim,
}) {
  return underDispatchAdvanceLock(runDir, dispatchAdvanceClaim, async () => {
    const binding = await readRuntimeBinding({ runDir, identity })
    return ensureTerminationRequest({ runDir, identity, binding, requestedAt })
  })
}

export async function publishRuntimeTerminationReceipt({
  runDir, identity, runtime, taskHandle, outcome, terminatedAt,
}) {
  const { binding, request } = await readTerminationRequest({ runDir, identity })
  return recordTerminationReceipt({
    runDir, identity, binding, terminationRequest: request,
    runtime, taskHandle, outcome, terminatedAt,
  })
}

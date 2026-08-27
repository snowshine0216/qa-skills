import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import {
  buildRuntimeBinding, buildTerminationRequest, freezeProjection, runtimeBindingPath,
  terminationReceiptPath, terminationRequestDigest, terminationRequestPath,
  validateTerminationRequest,
} from './runtimeTerminationContract.mjs'
import {
  readCanonicalRecord, writeCanonicalRecordExclusive,
} from './runtimeTerminationIo.mjs'
import {
  buildTerminationReceipt, validateTerminationReceipt,
} from './runtimeTerminationReceipt.mjs'

const BINDING_KEYS = [
  'schema_version', 'kind', 'unit_id', 'generation', 'dispatch_id', 'dispatch_digest',
  'request_digest', 'runtime', 'task_handle', 'manifest_path', 'request_index',
  'spawned_at', 'bound_at',
]

function coordinates(identity) {
  return { kind: identity.kind, unitId: identity.unit_id, generation: identity.generation }
}

function evidenceError(code, message) {
  const error = new Error(`${code}: ${message}`)
  error.code = code
  return error
}

export function validateRuntimeBinding({ runDir, binding, identity }) {
  const expected = buildRuntimeBinding({
    runDir,
    identity,
    runtime: binding?.runtime,
    taskHandle: binding?.task_handle,
    manifestPath: binding?.manifest_path ? `${runDir}/${binding.manifest_path}` : null,
    requestIndex: binding?.request_index,
    spawnedAt: binding?.spawned_at,
    boundAt: binding?.bound_at,
  })
  const actualKeys = Object.keys(binding ?? {}).sort()
  if (JSON.stringify(actualKeys) !== JSON.stringify([...BINDING_KEYS].sort())
      || binding.schema_version !== 1
      || canonicalLeanJson(binding) !== canonicalLeanJson(expected)) {
    throw evidenceError('RUNTIME_BINDING_INVALID', 'binding does not match the exact active attempt')
  }
  return freezeProjection({ ...expected })
}

async function readBindingRecord({ runDir, identity }) {
  const path = runtimeBindingPath({ runDir, ...coordinates(identity) })
  const { parsed } = await readCanonicalRecord({
    path, missingCode: 'RUNTIME_BINDING_REQUIRED', invalidCode: 'RUNTIME_BINDING_INVALID',
  })
  return validateRuntimeBinding({ runDir, binding: parsed, identity })
}

async function exactCanonicalBinding({ runDir, identity, supplied }) {
  const expected = validateRuntimeBinding({ runDir, binding: supplied, identity })
  const canonical = await readBindingRecord({ runDir, identity })
  if (canonicalLeanJson(expected) !== canonicalLeanJson(canonical)) {
    throw evidenceError('RUNTIME_BINDING_INVALID', 'supplied binding differs from canonical binding')
  }
  return canonical
}

export async function recordRuntimeBinding(input) {
  const binding = buildRuntimeBinding(input)
  const path = runtimeBindingPath({ runDir: input.runDir, ...coordinates(binding) })
  await writeCanonicalRecordExclusive({ path, value: binding, invalidCode: 'RUNTIME_BINDING_INVALID' })
  return path
}

export async function readRuntimeBinding({ runDir, identity }) {
  return readBindingRecord({ runDir, identity })
}

export async function readTerminationRequest({ runDir, identity }) {
  const binding = await readBindingRecord({ runDir, identity })
  const request = await readRequestRecord({ runDir, identity, binding })
  return freezeProjection({ binding, request })
}

async function readRequestRecord({ runDir, identity, binding }) {
  const path = terminationRequestPath({ runDir, ...coordinates(identity) })
  const { parsed } = await readCanonicalRecord({
    path, missingCode: 'TERMINATION_REQUEST_REQUIRED', invalidCode: 'TERMINATION_REQUEST_INVALID',
  })
  return validateTerminationRequest({ binding, request: parsed })
}

async function exactCanonicalRequest({ runDir, identity, binding, supplied }) {
  const expected = validateTerminationRequest({ binding, request: supplied })
  const canonical = await readRequestRecord({ runDir, identity, binding })
  if (canonicalLeanJson(expected) !== canonicalLeanJson(canonical)) {
    throw evidenceError('TERMINATION_REQUEST_INVALID', 'supplied request differs from canonical request')
  }
  return canonical
}

function requestProjection(path, request, created) {
  return freezeProjection({
    path, request, termination_request_digest: terminationRequestDigest(request), created,
  })
}

export async function ensureTerminationRequest({ runDir, identity, binding, requestedAt }) {
  const exactBinding = await exactCanonicalBinding({ runDir, identity, supplied: binding })
  const request = buildTerminationRequest({ binding: exactBinding, requestedAt })
  const path = terminationRequestPath({ runDir, ...coordinates(identity) })
  await exactCanonicalBinding({ runDir, identity, supplied: exactBinding })
  try {
    await writeCanonicalRecordExclusive({
      path, value: request, invalidCode: 'TERMINATION_REQUEST_INVALID',
    })
    return requestProjection(path, request, true)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  const currentBinding = await exactCanonicalBinding({ runDir, identity, supplied: exactBinding })
  const existing = await readRequestRecord({ runDir, identity, binding: currentBinding })
  return requestProjection(path, existing, false)
}

export async function recordTerminationReceipt({
  runDir, identity, binding, terminationRequest, runtime, taskHandle, outcome, terminatedAt,
}) {
  const firstBinding = await exactCanonicalBinding({ runDir, identity, supplied: binding })
  const firstRequest = await exactCanonicalRequest({
    runDir, identity, binding: firstBinding, supplied: terminationRequest,
  })
  const receipt = buildTerminationReceipt({
    binding: firstBinding, terminationRequest: firstRequest,
    runtime, taskHandle, outcome, terminatedAt,
  })
  const exactBinding = await exactCanonicalBinding({ runDir, identity, supplied: firstBinding })
  const exactRequest = await exactCanonicalRequest({
    runDir, identity, binding: exactBinding, supplied: firstRequest,
  })
  const path = terminationReceiptPath({ runDir, ...coordinates(identity) })
  await writeCanonicalRecordExclusive({
    path, value: receipt, invalidCode: 'TERMINATION_RECEIPT_INVALID',
  })
  return validateTerminationReceipt({
    binding: exactBinding, terminationRequest: exactRequest, receipt,
  })
}

export async function readTerminationConfirmation({
  runDir, identity, binding, terminationRequest,
}) {
  const firstBinding = await exactCanonicalBinding({ runDir, identity, supplied: binding })
  const firstRequest = await exactCanonicalRequest({
    runDir, identity, binding: firstBinding, supplied: terminationRequest,
  })
  const path = terminationReceiptPath({ runDir, ...coordinates(identity) })
  const { parsed: receipt } = await readCanonicalRecord({
    path, missingCode: 'TERMINATION_RECEIPT_REQUIRED', invalidCode: 'TERMINATION_RECEIPT_INVALID',
  })
  const exactBinding = await exactCanonicalBinding({ runDir, identity, supplied: firstBinding })
  const exactRequest = await exactCanonicalRequest({
    runDir, identity, binding: exactBinding, supplied: firstRequest,
  })
  return validateTerminationReceipt({
    binding: exactBinding, terminationRequest: exactRequest, receipt,
  })
}

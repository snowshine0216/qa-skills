import {
  publishRuntimeBinding,
  publishRuntimeTerminationReceipt,
  publishRuntimeTerminationRequest,
} from './runtimeTerminationAdapter.mjs'
import { validateDispatchIdentity } from './dispatchAttemptIdentity.mjs'

function required(opts, key, flag = key) {
  const value = opts[key]
  if (value === undefined || value === null || value === '') {
    const error = new Error(`${flag} is required`)
    error.code = 'RUNTIME_ADAPTER_USAGE'
    throw error
  }
  return value
}

function requestIndex(opts) {
  const value = Number(required(opts, 'requestIndex', '--request-index'))
  if (!Number.isInteger(value) || value < 0) {
    const error = new Error('--request-index must be a nonnegative integer')
    error.code = 'RUNTIME_ADAPTER_USAGE'
    throw error
  }
  return value
}

function capturedIdentity(opts) {
  return validateDispatchIdentity({
    kind: required(opts, 'dispatchKind', '--kind'),
    unit_id: required(opts, 'unitId', '--unit-id'),
    generation: Number(required(opts, 'attempt', '--attempt')),
    dispatch_id: required(opts, 'dispatchId', '--dispatch-id'),
    dispatch_digest: required(opts, 'dispatchDigest', '--dispatch-digest'),
    request_digest: required(opts, 'requestDigest', '--request-digest'),
  })
}

async function bindingCommand(opts) {
  return publishRuntimeBinding({
    runDir: required(opts, 'runDir', 'runDir'),
    manifestPath: required(opts, 'manifestPath', '--manifest-path'),
    requestIndex: requestIndex(opts),
    identity: capturedIdentity(opts),
    runtime: required(opts, 'runtime', '--runtime'),
    taskHandle: required(opts, 'taskHandle', '--task-handle'),
    spawnedAt: required(opts, 'spawnedAt', '--spawned-at'),
    boundAt: required(opts, 'boundAt', '--bound-at'),
  })
}

async function requestCommand(opts) {
  return publishRuntimeTerminationRequest({
    runDir: required(opts, 'runDir', 'runDir'),
    identity: capturedIdentity(opts),
    requestedAt: required(opts, 'requestedAt', '--requested-at'),
  })
}

async function receiptCommand(opts) {
  return publishRuntimeTerminationReceipt({
    runDir: required(opts, 'runDir', 'runDir'),
    identity: capturedIdentity(opts),
    runtime: required(opts, 'runtime', '--runtime'),
    taskHandle: required(opts, 'taskHandle', '--task-handle'),
    outcome: required(opts, 'outcome', '--outcome'),
    terminatedAt: required(opts, 'terminatedAt', '--terminated-at'),
  })
}

const COMMANDS = Object.freeze({
  'record-runtime-binding': bindingCommand,
  'request-runtime-termination': requestCommand,
  'record-runtime-termination': receiptCommand,
})

export async function runRuntimeTerminationAdapterCli(opts, io = console) {
  const command = COMMANDS[opts.stage]
  if (!command) throw new Error(`unsupported runtime adapter command ${opts.stage}`)
  try {
    const result = await command(opts)
    io.log(JSON.stringify(result, null, 2))
    return result
  } catch (error) {
    io.error(`${opts.stage}: ${error.message}`)
    process.exitCode = error.code === 'RUNTIME_ADAPTER_USAGE' ? 1 : 2
    return null
  }
}

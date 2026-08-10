import { isAbsolute } from 'node:path'
import { buildAttemptEvidence } from './attempt-evidence.mjs'
import { canonicalJson } from './canonical-json.mjs'
import { deepFreeze, hasExactKeys } from './observation-schema.mjs'
import { sha256 } from './sha256.mjs'

export const OBSERVATION_RESUME_STATE_SCHEMA_ID = 'customer-defect-triage/observation-resume-state/v1'
export const OBSERVATION_STREAM_RECEIPT_SCHEMA_ID = 'customer-defect-triage/observation-stream-write-receipt/v1'

const STREAMS = Object.freeze(['trace', 'cost', 'journal'])
const RETRY_REASONS = Object.freeze(['TERMINAL_ATTEMPT_RETRYABLE', 'INVALID_STREAM_RECEIPT', 'INVALID_RESUME_WRITERS', 'PARTIAL_WRITE:trace', 'PARTIAL_WRITE:cost', 'PARTIAL_WRITE:journal'])
const RECEIPT_KEYS = Object.freeze(['schemaVersion', 'stream', 'writeId', 'recordHash'])
const STATE_KEYS = Object.freeze(['schemaVersion', 'status', 'manifestHash', 'resultHash', 'receiptHash', 'attemptId', 'retryOfAttemptId', 'receipts'])
const RETRY_STATE_KEYS = Object.freeze([...STATE_KEYS, 'reason'])
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const text = (value) => typeof value === 'string' && value.length > 0
const failure = (reason) => deepFreeze({ status: 'retryable_incomplete', reason, receipts: deepFreeze({}) })
const sameTriple = (left, right) => left.manifestHash === right.manifestHash && left.resultHash === right.resultHash && left.receiptHash === right.receiptHash
const snapshot = (value) => deepFreeze(structuredClone(value))

const safeRead = async (path, deps) => {
  if (!isAbsolute(path) || typeof deps?.readJson !== 'function') throw new Error('INVALID_RESUME_PATH')
  try {
    const value = await deps.readJson(path)
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('malformed')
    return value
  } catch { throw new Error('MALFORMED_OR_MISSING_ARTIFACT') }
}

const recordFor = (stream, attempt, receiptHash) => deepFreeze({
  schemaVersion: 'customer-defect-triage/observation-resume-record/v1', stream, manifestHash: attempt.manifestHash,
  resultHash: attempt.resultHash, receiptHash, attemptId: attempt.attemptId, payloadHash: sha256(canonicalJson({ stream, attempt })), attempt,
})
const recordsFor = (attempt, receiptHash) => Object.fromEntries(STREAMS.map((stream) => [stream, recordFor(stream, attempt, receiptHash)]))
const receiptShape = (receipt, stream) => hasExactKeys(receipt, RECEIPT_KEYS) && receipt.schemaVersion === OBSERVATION_STREAM_RECEIPT_SCHEMA_ID &&
  receipt.stream === stream && text(receipt.writeId) && hash(receipt.recordHash)
const receiptMatches = (receipt, stream, record) => hasExactKeys(receipt, RECEIPT_KEYS) && receipt.schemaVersion === OBSERVATION_STREAM_RECEIPT_SCHEMA_ID &&
  receipt.stream === stream && text(receipt.writeId) && receipt.recordHash === sha256(canonicalJson(record))
const validReceiptMap = (receipts, records) => receipts && typeof receipts === 'object' && !Array.isArray(receipts) &&
  Object.keys(receipts).every((stream) => STREAMS.includes(stream) && receiptShape(receipts[stream], stream) && (!records || receiptMatches(receipts[stream], stream, records[stream])))
const persistedReceiptsMatch = async (receipts, records, readers) => {
  if (Object.keys(receipts).length === 0) return true
  if (!hasExactKeys(readers, STREAMS) || STREAMS.some((stream) => typeof readers[stream] !== 'function')) return false
  try {
    for (const stream of Object.keys(receipts)) {
      const persisted = snapshot(await readers[stream](receipts[stream].writeId))
      if (!receiptMatches(persisted, stream, records[stream]) || canonicalJson(persisted) !== canonicalJson(receipts[stream])) return false
    }
    return true
  } catch { return false }
}

const validState = (state, records) => {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false
  const common = [state.manifestHash, state.resultHash, state.receiptHash].every(hash) && text(state.attemptId) &&
    (state.retryOfAttemptId === null || text(state.retryOfAttemptId)) && validReceiptMap(state.receipts, records)
  if (!common || state.schemaVersion !== OBSERVATION_RESUME_STATE_SCHEMA_ID) return false
  if (state.status === 'completed') return hasExactKeys(state, STATE_KEYS) && hasExactKeys(state.receipts, STREAMS)
  return state.status === 'retryable_incomplete' && hasExactKeys(state, RETRY_STATE_KEYS) && RETRY_REASONS.includes(state.reason) &&
    Object.keys(state.receipts).length < STREAMS.length && (state.reason !== 'TERMINAL_ATTEMPT_RETRYABLE' || Object.keys(state.receipts).length === 0)
}

const stateFor = (status, triple, attempt, receipts, reason) => deepFreeze({
  schemaVersion: OBSERVATION_RESUME_STATE_SCHEMA_ID, status, ...triple, attemptId: attempt.attemptId,
  retryOfAttemptId: attempt.retryOfAttemptId, receipts, ...(reason ? { reason } : {}),
})

const writeStreams = async (records, writers, completed = {}) => {
  if (!hasExactKeys(writers, STREAMS) || STREAMS.some((stream) => typeof writers[stream] !== 'function')) return { receipts: completed, reason: 'INVALID_RESUME_WRITERS' }
  const receipts = { ...completed }
  for (const stream of STREAMS) {
    if (receipts[stream]) continue
    try {
      const rawReceipt = await writers[stream](records[stream])
      const receipt = snapshot(rawReceipt)
      if (!receiptMatches(receipt, stream, records[stream])) return { receipts, reason: 'INVALID_STREAM_RECEIPT' }
      receipts[stream] = receipt
    } catch { return { receipts, reason: `PARTIAL_WRITE:${stream}` } }
  }
  return validReceiptMap(receipts, records) && hasExactKeys(receipts, STREAMS) ? { receipts, reason: null } : { receipts, reason: 'INVALID_STREAM_RECEIPT' }
}

const retryAllowed = (previous, attempt) => previous.status === 'retryable_incomplete' && previous.reason === 'TERMINAL_ATTEMPT_RETRYABLE' &&
  previous.manifestHash === attempt.manifestHash && previous.retryOfAttemptId === null && Object.keys(previous.receipts).length === 0 && previous.attemptId !== attempt.attemptId &&
  attempt.retryOfAttemptId === previous.attemptId
const sameAttemptRecovery = (previous, triple, attempt) => previous && sameTriple(previous, triple) &&
  previous.attemptId === attempt.attemptId && previous.retryOfAttemptId === attempt.retryOfAttemptId

export const validateCompletedObservationResume = async (state, attempt, receiptHash, receiptReaders) => {
  try {
    const value = snapshot(state)
    const records = recordsFor(attempt, receiptHash)
    const bound = value.status === 'completed' && value.manifestHash === attempt.manifestHash &&
      value.resultHash === attempt.resultHash && value.receiptHash === receiptHash &&
      value.attemptId === attempt.attemptId && value.retryOfAttemptId === attempt.retryOfAttemptId
    if (!hash(receiptHash) || !bound || !validState(value, records) || !await persistedReceiptsMatch(value.receipts, records, receiptReaders)) {
      throw new Error('INVALID_COMPLETED_RESUME')
    }
    return value
  } catch { throw new Error('INVALID_COMPLETED_RESUME') }
}

export const resumeObservationExtraction = async (manifestPath, resultPath, deps = {}) => {
  if (!isAbsolute(manifestPath) || !isAbsolute(resultPath) || !isAbsolute(deps.receiptPath)) return failure('INVALID_RESUME_PATH')
  let manifest
  let result
  let receipt
  try {
    manifest = await safeRead(manifestPath, deps)
    if (resultPath !== manifest?.resultPath) return failure('RESULT_PATH_MISMATCH')
    const artifacts = await Promise.all([safeRead(resultPath, deps), safeRead(deps.receiptPath, deps)])
    result = artifacts[0]
    receipt = artifacts[1]
  } catch (error) { return failure(error.message) }
  const triple = { manifestHash: sha256(canonicalJson(manifest)), resultHash: sha256(canonicalJson(result)), receiptHash: sha256(canonicalJson(receipt)) }
  let attempt
  try { attempt = buildAttemptEvidence({ manifest, result, receipt, rateCard: deps.rateCard, versionBundle: deps.versionBundle }) } catch (error) { return failure(error.message) }
  const records = recordsFor(attempt, triple.receiptHash)
  let previous = null
  try { previous = typeof deps.findResume === 'function' ? snapshot(await deps.findResume({ manifestHash: triple.manifestHash })) : null } catch { return failure('INVALID_RESUME_STATE') }
  if (previous !== null && (!validState(previous) || sameTriple(previous, triple) && !validState(previous, records))) return failure('INVALID_RESUME_STATE')
  if (previous && sameTriple(previous, triple) && !await persistedReceiptsMatch(previous.receipts, records, deps.receiptReaders)) return failure('INVALID_PERSISTED_RECEIPT')
  if (previous?.status === 'completed' && sameTriple(previous, triple)) return deepFreeze(previous)
  if (attempt.retryOfAttemptId !== null && !sameAttemptRecovery(previous, triple, attempt) && (!previous || !retryAllowed(previous, attempt))) return failure('RESUME_CONFLICT')
  if (previous && !sameTriple(previous, triple) && !retryAllowed(previous, attempt)) return failure('RESUME_CONFLICT')
  if (attempt.status !== 'completed') return stateFor('retryable_incomplete', triple, attempt, deepFreeze({}), 'TERMINAL_ATTEMPT_RETRYABLE')
  const written = await writeStreams(records, deps.writers, sameTriple(previous ?? triple, triple) ? previous?.receipts : {})
  if (written.reason) return stateFor('retryable_incomplete', triple, attempt, deepFreeze(written.receipts), written.reason)
  return stateFor('completed', triple, attempt, deepFreeze(written.receipts))
}

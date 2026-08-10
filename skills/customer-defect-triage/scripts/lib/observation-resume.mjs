import { isAbsolute } from 'node:path'
import { buildAttemptEvidence } from './attempt-evidence.mjs'
import { canonicalJson } from './canonical-json.mjs'
import { deepFreeze, hasExactKeys } from './observation-schema.mjs'
import { sha256 } from './sha256.mjs'

const STREAMS = Object.freeze(['trace', 'cost', 'journal'])
const failure = (reason, receipts = {}) => deepFreeze({ status: 'retryable_incomplete', reason, receipts: deepFreeze(receipts) })
const sameTriple = (left, right) => left?.manifestHash === right.manifestHash && left?.resultHash === right.resultHash && left?.receiptHash === right.receiptHash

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
  resultHash: attempt.resultHash, receiptHash, attemptId: attempt.attemptId, payloadHash: sha256(canonicalJson({ stream, attempt })),
  attempt,
})

const writeStreams = async (attempt, receiptHash, writers, completed = {}) => {
  if (!hasExactKeys(writers, STREAMS) || STREAMS.some((stream) => typeof writers[stream] !== 'function')) throw new Error('INVALID_RESUME_WRITERS')
  const receipts = { ...completed }
  for (const stream of STREAMS) {
    if (receipts[stream]) continue
    try { receipts[stream] = await writers[stream](recordFor(stream, attempt, receiptHash)) } catch (error) {
      return failure(`PARTIAL_WRITE:${stream}`, receipts)
    }
  }
  return deepFreeze(receipts)
}

const retryAllowed = (previous, attempt) => previous?.attemptId !== attempt.attemptId && previous?.retryOfAttemptId === null &&
  attempt.retryOfAttemptId === previous?.attemptId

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
  const manifestHash = sha256(canonicalJson(manifest))
  const resultHash = sha256(canonicalJson(result))
  const receiptHash = sha256(canonicalJson(receipt))
  const triple = { manifestHash, resultHash, receiptHash }
  const previous = typeof deps.findResume === 'function' ? await deps.findResume({ manifestHash }) : null
  if (previous?.status === 'completed' && sameTriple(previous, triple)) return deepFreeze(previous)
  try {
    const attempt = buildAttemptEvidence({ manifest, result, receipt, rateCard: deps.rateCard })
    if (previous && !sameTriple(previous, triple) && !retryAllowed(previous, attempt)) return failure('RESUME_CONFLICT')
    if (attempt.status !== 'completed') return failure('TERMINAL_ATTEMPT_RETRYABLE')
    const written = await writeStreams(attempt, receiptHash, deps.writers, previous?.receipts)
    if (written.status === 'retryable_incomplete') {
      return deepFreeze({ ...written, ...triple, attemptId: attempt.attemptId, retryOfAttemptId: attempt.retryOfAttemptId })
    }
    return deepFreeze({ status: 'completed', ...triple, attemptId: attempt.attemptId, receipts: written })
  } catch (error) { return failure(error.message) }
}

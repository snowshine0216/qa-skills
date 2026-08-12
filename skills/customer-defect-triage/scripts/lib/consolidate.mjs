import { buildAttemptEvidence } from './attempt-evidence.mjs'
import { canonicalJson } from './canonical-json.mjs'
import { validateCompletedObservationResume } from './observation-resume.mjs'
import { deepFreeze, hasExactKeys } from './observation/schema.mjs'
import { sha256 } from './sha256.mjs'
import { deriveIssueFingerprint, validateSourceRevision } from './source-revision.mjs'
import { deriveTriage } from './triage-reducer.mjs'

export const TRIAGE_CONSOLIDATION_SCHEMA_ID = 'customer-defect-triage/triage-consolidation/v1'

const SOURCE_KEYS = Object.freeze(['issueKey', 'sourceRevision', 'promptHash', 'versionBundleId'])
const EXTRACTION_KEYS = Object.freeze(['manifest', 'result', 'receipt', 'versionBundle', 'rateCard', 'attempt', 'resumeState'])
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const sourceValid = (source) => hasExactKeys(source, SOURCE_KEYS) && /^[A-Z][A-Z0-9]+-\d+$/.test(source.issueKey) &&
  hash(source.promptHash) && hash(source.versionBundleId)
const snapshot = (value) => deepFreeze(structuredClone(value))
const equal = (left, right) => canonicalJson(left) === canonicalJson(right)

const identityFor = (source) => {
  const values = { issueKey: source.issueKey, sourceRevision: source.sourceRevision, promptHash: source.promptHash, versionBundleId: source.versionBundleId }
  return deepFreeze({ ...values, consolidationId: sha256(canonicalJson(values)) })
}

const errorRecord = (identity, reason) => deepFreeze({ schemaVersion: TRIAGE_CONSOLIDATION_SCHEMA_ID,
  status: 'retryable_error', identity, issueKey: identity.issueKey, sourceRevision: identity.sourceRevision, reason })

const extractionValid = async (extraction, source, receiptReaders) => {
  if (!hasExactKeys(extraction, EXTRACTION_KEYS)) return null
  try {
    const attempt = buildAttemptEvidence(extraction)
    const manifest = extraction.manifest
    const sourceRevision = validateSourceRevision(manifest.sourceRevision)
    const fingerprint = deriveIssueFingerprint({ issueKey: manifest.issueKey, sourceRevision, sanitizedInputHash: manifest.sanitizedInputHash })
    const bound = manifest.issueKey === source.issueKey && manifest.sourceRevision === source.sourceRevision && manifest.promptHash === source.promptHash &&
      manifest.versionBundleId === source.versionBundleId && manifest.issueFingerprint === fingerprint && extraction.result.issueKey === source.issueKey &&
      attempt.status === 'completed' && equal(attempt, extraction.attempt)
    if (bound) await validateCompletedObservationResume(extraction.resumeState, attempt, sha256(canonicalJson(extraction.receipt)), receiptReaders)
    return bound ? attempt : null
  } catch { return null }
}

const completedRecord = (source, identity, extraction, attempt) => deepFreeze({
  schemaVersion: TRIAGE_CONSOLIDATION_SCHEMA_ID, status: 'completed', identity,
  issueKey: source.issueKey, sourceRevision: source.sourceRevision, observations: extraction.result.observations,
  triage: deriveTriage(extraction.result.observations),
  modelTrace: {
    attemptId: attempt.attemptId, retryOfAttemptId: attempt.retryOfAttemptId, manifestHash: attempt.manifestHash,
    resultHash: attempt.resultHash, receiptHash: sha256(canonicalJson(extraction.receipt)), promptHash: source.promptHash,
    versionBundleId: source.versionBundleId, requestedProvider: attempt.requestedProvider, requestedModel: attempt.requestedModel,
    observedProvider: attempt.observedProvider, observedModel: attempt.observedModel,
  },
})

const publish = async (record, deps) => {
  if (typeof deps?.findConsolidation !== 'function' || typeof deps?.writeConsolidation !== 'function') return errorRecord(record.identity, 'INVALID_CONSOLIDATION_BOUNDARY')
  let existing
  try { existing = await deps.findConsolidation(record.identity) } catch { return errorRecord(record.identity, 'CONSOLIDATION_READ_FAILED') }
  if (existing !== null && existing !== undefined) {
    try { return equal(snapshot(existing), record) ? snapshot(existing) : errorRecord(record.identity, 'CONSOLIDATION_CONFLICT') } catch { return errorRecord(record.identity, 'CONSOLIDATION_CONFLICT') }
  }
  try {
    const written = snapshot(await deps.writeConsolidation(record))
    return equal(written, record) ? written : errorRecord(record.identity, 'CONSOLIDATION_WRITE_CONFLICT')
  } catch { return errorRecord(record.identity, 'CONSOLIDATION_WRITE_FAILED') }
}

export const consolidateIssue = async (sourceRecord, deps = {}) => {
  if (!sourceValid(sourceRecord)) return deepFreeze({ status: 'retryable_error', reason: 'INVALID_CONSOLIDATION_IDENTITY' })
  let source
  try { source = snapshot({ ...sourceRecord, sourceRevision: validateSourceRevision(sourceRecord.sourceRevision) }) } catch { return deepFreeze({ status: 'retryable_error', reason: 'INVALID_CONSOLIDATION_IDENTITY' }) }
  const identity = identityFor(source)
  let extraction
  try { extraction = snapshot(deps.extraction) } catch { return publish(errorRecord(identity, 'EXTRACTION_INCOMPLETE'), deps) }
  const attempt = await extractionValid(extraction, source, deps.receiptReaders)
  return publish(attempt ? completedRecord(source, identity, extraction, attempt) : errorRecord(identity, 'EXTRACTION_INCOMPLETE'), deps)
}

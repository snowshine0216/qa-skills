import { readFile } from 'node:fs/promises'
import { isApprovedVisibleStatus } from './knowledgeInventory.mjs'

const SCHEMA_VERSION = 1
const invalid = message => {
  const error = new Error(message)
  error.code = 'REVIEW_STATE_PROJECTION_INVALID'
  return error
}
const missing = (path, cause) => {
  const error = new Error(`Review-state projection is missing at ${path}`, { cause })
  error.code = 'REVIEW_STATE_PROJECTION_MISSING'
  error.path = path
  return error
}

const validateRecord = record => {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw invalid('Review-state projection records must be objects')
  }
  if (typeof record.artifact_id !== 'string' || !record.artifact_id) {
    throw invalid('Review-state projection record artifact_id is required')
  }
  if (!/^sha256:[a-f0-9]{64}$/.test(record.artifact_digest ?? '')) {
    throw invalid(`Review-state projection record ${record.artifact_id} requires a canonical SHA-256 artifact_digest`)
  }
  if (!isApprovedVisibleStatus(record.projected_status)) {
    throw invalid(`Unsupported projected status: ${record.projected_status}`)
  }
  const evidenceRefs = record.evidence_refs ?? []
  if (!Array.isArray(evidenceRefs)) {
    throw invalid(`Review-state projection record ${record.artifact_id} evidence_refs must be an array`)
  }
  if (!evidenceRefs.every(ref => typeof ref === 'string')) {
    throw invalid(`Review-state projection record ${record.artifact_id} evidence_refs must contain strings`)
  }
  return Object.freeze({ ...record, evidence_refs: Object.freeze([...evidenceRefs]) })
}
const recordKey = record => `${record.artifact_id}\u0000${record.artifact_digest}`
const duplicateRecord = records => records.find((record, index) => (
  records.findIndex(candidate => recordKey(candidate) === recordKey(record)) !== index
))

export const validateReviewStateSnapshot = snapshot => {
  if (snapshot?.schema_version !== SCHEMA_VERSION) {
    throw invalid(`Unsupported review-state projection schema: ${snapshot?.schema_version}`)
  }
  if (!Array.isArray(snapshot.records)) throw invalid('Review-state projection records must be an array')
  const records = snapshot.records.map(validateRecord)
  const duplicate = duplicateRecord(records)
  if (duplicate) {
    throw invalid(`Duplicate review-state projection record for ${duplicate.artifact_id} at ${duplicate.artifact_digest}`)
  }
  return Object.freeze({ ...snapshot, records: Object.freeze(records) })
}

export const readReviewStateSnapshot = async path => {
  try {
    return validateReviewStateSnapshot(JSON.parse(await readFile(path, 'utf8')))
  } catch (error) {
    if (error.code === 'ENOENT') throw missing(path, error)
    throw error
  }
}

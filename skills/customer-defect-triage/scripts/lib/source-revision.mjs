import { canonicalJson } from './canonical-json.mjs'
import { sha256 } from './sha256.mjs'

const ISO_WITH_TIMEZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')

export const validateSourceRevision = (sourceRevision) => {
  if (typeof sourceRevision !== 'string' || !ISO_WITH_TIMEZONE.test(sourceRevision) || Number.isNaN(Date.parse(sourceRevision))) {
    throw new Error('INVALID_SOURCE_REVISION')
  }
  return new Date(sourceRevision).toISOString()
}

export const deriveIssueFingerprint = ({ issueKey, sourceRevision, sanitizedInputHash } = {}) => {
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(issueKey ?? '') || !hash(sanitizedInputHash)) throw new Error('INVALID_ISSUE_FINGERPRINT')
  return sha256(canonicalJson({ issueKey, sourceRevision: validateSourceRevision(sourceRevision), sanitizedInputHash }))
}

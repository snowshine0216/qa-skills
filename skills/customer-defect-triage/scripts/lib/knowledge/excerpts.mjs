import { redactText } from '../redact-sensitive.mjs'
import { fail } from './identity.mjs'

export const EXCERPT_LIMIT = 240

export const isEvidenceId = (value) => typeof value === 'string' && value.length > 0

export const assertEvidenceIds = (observations) => {
  if (!Array.isArray(observations) || observations.some((item) => !isEvidenceId(item?.evidenceId))) {
    fail('INVALID_EVIDENCE_REF')
  }
}

export const boundExcerpt = (value) => {
  const result = redactText(value ?? '')
  if (result.findings.length > 0) fail('SECRET_FINDING')
  return result.text.slice(0, EXCERPT_LIMIT)
}

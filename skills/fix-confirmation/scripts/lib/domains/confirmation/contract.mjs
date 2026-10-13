import { assertJsonValue } from '../../../../../../lib/q4-workflow/evidence/values.mjs'
import { assertSafeContent, safeId } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'

export const READ_STATUSES = ['complete', 'partial', 'denied', 'unavailable', 'failed', 'not-read', 'not-applicable']
const RESERVED = ['attempts', 'observations', 'outstandingChecks', 'review', 'inputDigest', 'invocationDigest', 'invocationSourceKey', 'resumedFrom']
const RESUME_FIELDS = ['apiVersion', 'actor', 'permitted', 'sourceKey', 'resume', 'changes', 'effort', 'usage', 'sourceAsOf']
const CHECK_STATUSES = ['pass', 'fail', 'blocked', 'not-run', 'inconclusive']
export function validateInput(input) {
  if (!input || input.apiVersion !== 'q4-workflow/v1') throw new Error('UNSUPPORTED_SCHEMA')
  assertJsonValue(input)
  assertSafeContent(input)
  if (RESERVED.some(field => field in input)) throw new Error('INVALID_CONTRACT')
  if (input.permitted !== true || typeof input.sourceKey !== 'string' || !input.sourceKey || typeof input.actor !== 'string' || !input.actor || (!input.resume && !Array.isArray(input.checks))) throw new Error('INVALID_CONTRACT')
  for (const field of ['symptom', 'expectedBehavior', 'scope']) {
    if (input[field] != null && typeof input[field] !== 'string') throw new Error('INVALID_CONTRACT')
  }
  if (input.resume) {
    if (typeof input.resume !== 'object' || Array.isArray(input.resume) || Object.keys(input).some(key => !RESUME_FIELDS.includes(key))) throw new Error('INVALID_CONTRACT')
    safeId(input.resume.workId)
    if (typeof input.resume.revisionId !== 'string' || !input.resume.revisionId || typeof input.resume.digest !== 'string' || !input.resume.digest) throw new Error('INVALID_CONTRACT')
    const allowed = ['target', 'scope', 'symptom', 'expectedBehavior', 'checks', 'executionFingerprint', 'evidenceFingerprint']
    if (input.changes && Object.keys(input.changes).some(key => !allowed.includes(key))) throw new Error('INVALID_CONTRACT')
    if (input.changes) validateInput({ ...input, ...input.changes, resume: null, checks: input.changes.checks ?? [] })
    return input
  }
  if (input.workId) safeId(input.workId)
  const ids = input.checks.map(check => check.id)
  if (new Set(ids).size !== ids.length) throw new Error('INVALID_CONTRACT')
  for (const check of input.checks) {
    safeId(check.id)
    if (!['original-symptom', 'regression'].includes(check.purpose) || typeof check.required !== 'boolean' ||
      typeof check.applicable !== 'boolean' || !check.oracle || !check.applicabilitySource) throw new Error('INVALID_CONTRACT')
  }
  return input
}

export function validateObservation(observation) {
  if (!observation || !CHECK_STATUSES.includes(observation.status)) throw new Error('INVALID_OBSERVATION')
  assertJsonValue(observation)
  assertSafeContent(observation)
  if ((observation.evidence ?? []).some(item => typeof item.content === 'string' && item.sanitized !== true)) throw new Error('UNSAFE_CONTENT')
  return observation
}

export function validateReceipt(receipt) {
  if (!receipt?.sourceId || !READ_STATUSES.includes(receipt.status) || !receipt.coverage) throw new Error('INVALID_SOURCE_RECEIPT')
  assertJsonValue(receipt)
  assertSafeContent(receipt)
  return receipt
}

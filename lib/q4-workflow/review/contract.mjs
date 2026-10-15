import { SCHEMA } from '../evidence/codec.mjs'
import { assertJsonValue } from '../evidence/values.mjs'
import { assertSafeContent, safeId } from '../evidence/safety.mjs'

export const meaningful = value => typeof value === 'string' && Boolean(value.trim())
export const actualInstant = value => meaningful(value) && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))
export function validateReview(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request) || !meaningful(request.id)) throw new Error('INVALID_CONTRACT')
  if ((request.apiVersion !== undefined && request.apiVersion !== 'q4-workflow/v1') ||
    (request.schema !== undefined && request.schema !== SCHEMA)) throw new Error('UNSUPPORTED_SCHEMA')
  assertJsonValue(request)
  assertSafeContent(request)
  safeId(request.id)
  if (![request.sourceKey, request.reviewer, request.expectedRevision, request.revisionId].every(meaningful) ||
    !/^[a-f0-9]{64}$/.test(request.digest) || !actualInstant(request.reviewedAt) ||
    !['accept', 'correct', 'reject', 'defer'].includes(request.action) ||
    (request.reason != null && !meaningful(request.reason)) ||
    (['correct', 'reject'].includes(request.action) && !meaningful(request.reason)) ||
    (request.action === 'defer' && request.revisitAt !== undefined && (!actualInstant(request.revisitAt) || Date.parse(request.revisitAt) <= Date.parse(request.reviewedAt)))) {
    throw new Error('INVALID_CONTRACT')
  }
}

export function assertExactResult(request, saved, result) {
  if (saved.revisionId !== request.expectedRevision) throw new Error('STALE_REVISION')
  if (result.revisionId !== request.revisionId || result.digest !== request.digest) throw new Error('STALE_REVIEW')
}

export function validateCorrection(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request) || !meaningful(request.id)) throw new Error('INVALID_CONTRACT')
  if ((request.apiVersion !== undefined && request.apiVersion !== 'q4-workflow/v1') ||
    (request.schema !== undefined && request.schema !== SCHEMA)) throw new Error('UNSUPPORTED_SCHEMA')
  assertJsonValue(request)
  assertSafeContent(request)
  safeId(request.id)
  if (![request.sourceKey, request.actor, request.source, request.reason, request.expectedRevision, request.revisionId].every(meaningful) ||
    !/^[a-f0-9]{64}$/.test(request.digest) || !actualInstant(request.recordedAt) || !actualInstant(request.actualAt) ||
    !request.changes || typeof request.changes !== 'object' || Array.isArray(request.changes) || !Object.keys(request.changes).length) {
    throw new Error('INVALID_CONTRACT')
  }
  if (['target', 'scope', 'checks', 'symptom', 'expectedBehavior'].some(key => Object.hasOwn(request.changes, key))) {
    throw new Error('RELATED_WORK_REQUIRED')
  }
  if (['id', 'workId', 'attemptId', 'inputDigest', 'sourceKey', 'actor', 'taskKind', 'jiraKey',
    'verdict', 'lifecycle', 'review', 'reviewOperation', 'correction', 'apiVersion', 'attempts'].some(key => Object.hasOwn(request.changes, key))) {
    throw new Error('INVALID_CORRECTION')
  }
}

import { toEpochMs } from './identity.mjs'
import { affectedCustomersText } from '../view/presentation.mjs'

export const NO_PROGRESS_COMMENT_SCHEMA = 'no-progress-comment/v1'
const THRESHOLD_MS = 14 * 86_400_000
const DAY_MS = 86_400_000

const dto = (fields) => Object.freeze({
  schemaVersion: NO_PROGRESS_COMMENT_SCHEMA,
  lastCommentAt: null,
  basis: null,
  basisAt: null,
  ageDays: null,
  ...fields,
})

function normalizeIso(value) {
  const ms = toEpochMs(value)
  return ms == null ? null : new Date(ms).toISOString()
}

function hasAffectedCustomers(value) {
  const text = affectedCustomersText(value)
  return typeof text === 'string' && text.trim() !== ''
}

function customerState({ issue, policy }) {
  const fields = issue?.fields
  const fieldId = policy?.affectedCustomersField
  if (!fields || typeof policy?.issueType !== 'string' || !Array.isArray(policy.projects) || !fieldId) {
    return 'incomplete'
  }
  const typeName = fields.issuetype?.name
  const projectKey = fields.project?.key
  if (!typeName || typeof projectKey !== 'string' || !Object.hasOwn(fields, fieldId)) return 'incomplete'
  if (typeName !== policy.issueType || !policy.projects.includes(projectKey)) return 'not-customer'
  return hasAffectedCustomers(fields[fieldId]) ? 'customer' : 'not-customer'
}

function agedClock({
  basis, basisAt, lastCommentAt, asOf, asOfMs, eligibleReason, youngReason, invalidReason,
}) {
  const basisMs = toEpochMs(basisAt)
  if (basisMs == null) return dto({ state: 'unknown', reason: invalidReason, asOf })
  if (asOfMs == null) return dto({ state: 'unknown', reason: 'invalid-clock', asOf })
  if (basisMs > asOfMs) return dto({ state: 'unknown', reason: invalidReason, asOf })
  const elapsed = asOfMs - basisMs
  const iso = normalizeIso(basisAt)
  return dto({
    state: elapsed >= THRESHOLD_MS ? 'eligible' : 'ineligible',
    reason: elapsed >= THRESHOLD_MS ? eligibleReason : youngReason,
    lastCommentAt,
    basis,
    basisAt: iso,
    ageDays: Math.floor(elapsed / DAY_MS),
    asOf,
  })
}

function latestCreated(comments) {
  return comments.reduce((latest, comment) => {
    const ms = toEpochMs(comment?.created)
    if (ms == null) return latest
    return latest == null || ms > latest.ms ? { ms, created: comment.created } : latest
  }, null)
}

function classifyClock({ issue, comments, asOf, asOfMs }) {
  if (!Array.isArray(comments)) {
    return dto({ state: 'unknown', reason: 'incomplete-evidence', asOf })
  }
  if (comments.length > 0) {
    const latest = latestCreated(comments)
    return agedClock({
      basis: 'latest-comment',
      basisAt: latest?.created,
      lastCommentAt: latest ? normalizeIso(latest.created) : null,
      asOf,
      asOfMs,
      eligibleReason: 'stale-comment',
      youngReason: 'recent-comment',
      invalidReason: 'invalid-comment-time',
    })
  }
  return agedClock({
    basis: 'issue-created',
    basisAt: issue.fields?.created ?? issue.created,
    lastCommentAt: null,
    asOf,
    asOfMs,
    eligibleReason: 'no-comments',
    youngReason: 'recent-creation',
    invalidReason: 'invalid-created-time',
  })
}

export function classifyNoProgressComment({ issue, comments, asOf, policy } = {}) {
  const snapshot = asOf ?? null
  const customer = customerState({ issue, policy })
  if (customer === 'incomplete') return dto({ state: 'unknown', reason: 'incomplete-evidence', asOf: snapshot })
  if (customer === 'not-customer') return dto({ state: 'ineligible', reason: 'not-customer', asOf: snapshot })
  const statusKey = issue.fields?.status?.statusCategory?.key
  if (typeof statusKey !== 'string' || statusKey === '') {
    return dto({ state: 'unknown', reason: 'incomplete-evidence', asOf: snapshot })
  }
  if (statusKey === 'done') return dto({ state: 'ineligible', reason: 'not-open', asOf: snapshot })
  return classifyClock({ issue, comments, asOf: snapshot, asOfMs: toEpochMs(asOf) })
}

export function isNoProgressRow(row) {
  return row?.noProgressComment?.schemaVersion === NO_PROGRESS_COMMENT_SCHEMA
    && row?.noProgressComment?.state === 'eligible'
}

export function noProgressCommentPolicyFrom(sourceConfig) {
  return {
    issueType: sourceConfig?.issueType,
    projects: sourceConfig?.projects,
    affectedCustomersField: sourceConfig?.requiredFields?.affectedCustomers?.fieldId,
  }
}

export function withNoProgressComment(row, { bundle, sourceConfig, asOf }) {
  return {
    ...row,
    noProgressComment: classifyNoProgressComment({
      issue: bundle?.issue,
      comments: bundle?.comments,
      asOf,
      policy: noProgressCommentPolicyFrom(sourceConfig),
    }),
  }
}

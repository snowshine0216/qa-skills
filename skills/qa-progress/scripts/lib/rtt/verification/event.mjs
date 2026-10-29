import { outcomeOfLabels, parseVerifyComment } from '../ai-verify.mjs'
import { authoritativeInstant } from '../../dashboard/calendar/proof-time.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

export const verificationInstant = (value, precision) => authoritativeInstant(
  typeof value === 'string' ? value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2') : value, precision)

const commentId = value => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value) ? value :
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : null

const textOf = body => typeof body === 'string' ? body : body?.text ?? (body?.type === 'hardBreak' ? '\n' :
  (Array.isArray(body?.content) ? body.content : []).map(textOf).join(body?.type === 'paragraph' ? '' : '\n'))
const commentFact = comment => ({ comment, parsed: parseVerifyComment(textOf(comment.body)),
  at: verificationInstant(comment.created, comment.createdPrecision) })

function timeGaps(observation, labels, facts, chosen) {
  const codes = []
  if (!observation.comments.terminalReached || observation.comments.status !== 'complete') codes.push('comments-truncated')
  if (new Set(labels.filter(label => ['ai-verify-pass', 'ai-verify-failed', 'ai-verify-blocked'].includes(label))).size > 1) {
    codes.push('verification-label-conflict')
  }
  if (!chosen || facts.some(fact => fact.at == null)) codes.push('verification-event-time-missing')
  if (chosen && facts.some(fact => fact.at >= chosen.at && fact.parsed.outcome !== chosen.parsed.outcome)) {
    codes.push('verification-temporal-disagreement')
  }
  const tied = facts.filter(fact => fact.at === chosen?.at)
  if (new Set(tied.map(fact => JSON.stringify([fact.comment.id ?? digestValue(fact.comment), fact.parsed]))).size > 1) codes.push('verification-latest-tie')
  if (facts.some(({ comment }) => comment.updated != null && (verificationInstant(comment.updated) == null || verificationInstant(comment.updated) !== verificationInstant(comment.created)))) {
    codes.push('verification-comment-edited')
  }
  if (chosen?.comment.id != null && commentId(chosen.comment.id) == null) codes.push('verification-comment-identity-unproven')
  const observed = verificationInstant(observation.observedAt, observation.observedPrecision)
  if (chosen?.at != null && observed != null && chosen.at > observed) codes.push('verification-after-observation')
  return codes.map(code => ({ code, action: 'Retain competing evidence; obtain unambiguous original verification proof.' }))
}

export function verificationEvent(observation, identity) {
  const rawLabels = observation.issue.fields?.labels
  const labels = Array.isArray(rawLabels) ? rawLabels : []
  const outcome = outcomeOfLabels(labels)
  const facts = observation.comments.entries.map(commentFact).filter(fact => fact.parsed.ok)
  const matching = facts.filter(fact => fact.parsed.outcome === outcome)
  const chosen = matching.toSorted((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)).at(-1)
  const gaps = [...timeGaps(observation, labels, facts, chosen),
    ...(Array.isArray(rawLabels) ? [] : [{ code: 'verification-labels-malformed', action: 'Read valid provider labels; retain raw membership.' }])]
  const eventTime = gaps.length || chosen?.at == null ? null : new Date(chosen.at).toISOString()
  const proof = { sourceId: observation.sourceId, sha256: digestValue(observation), commentId: chosen?.comment.id ?? null }
  const eventId = chosen && identity ? `rtt:${identity.site}:${identity.issueId}:comment:${commentId(chosen.comment.id) ?? digestValue(chosen.comment)}` : null
  return { recordId: observation.recordId ?? eventId, physicalRecordIds: [...(observation.physicalRecordIds ?? [])], eventId, identity, key: observation.issue.key, labels: [...labels], outcome,
    code: chosen?.parsed.code ?? (outcome === 'pass' ? null : 'unknown'), note: chosen?.parsed.note ?? '',
    eventTime, clock: { original: chosen?.comment.created ?? null, precision: chosen?.comment.createdPrecision ?? 'instant' },
    observedAt: observation.observedAt ?? null, proofRefs: [proof], gaps, original: observation }
}

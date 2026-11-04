import { outcomeOfLabels } from '../ai-verify.mjs'
import { providerCommentId as commentId, parsedComment } from './comment-facts.mjs'
import { verificationInstant } from './instant.mjs'
import { legacyLabelFact } from './legacy-label-fact.mjs'
import { fixCommentFact } from './fix-comment-fact.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

export { verificationInstant }

const commentFact = comment => ({ comment, parsed: parsedComment(comment),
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
  if (chosen?.comment?.id != null && commentId(chosen.comment.id) == null) codes.push('verification-comment-identity-unproven')
  const observed = verificationInstant(observation.observedAt, observation.observedPrecision)
  if (chosen?.at != null && observed != null && chosen.at > observed) codes.push('verification-after-observation')
  return codes.map(code => ({ code, action: 'Retain competing evidence; obtain unambiguous original verification proof.' }))
}

function eventContext(observation, association) {
  const rawLabels = association?.labels ?? observation.issue.fields?.labels
  const labels = Array.isArray(rawLabels) ? rawLabels : []
  const outcome = outcomeOfLabels(labels)
  const facts = (association?.entries ?? observation.comments.entries).map(commentFact).filter(fact => fact.parsed.ok)
  // D5/D1 apply only to the issue's current labels, never to a closed historical episode.
  const legacy = association ? null : fixCommentFact(observation, labels, facts) ?? legacyLabelFact(observation, labels, facts)
  const matching = legacy ? [legacy] : facts.filter(fact => fact.parsed.outcome === outcome)
  return { rawLabels, labels, outcome, facts, matching, independentOwner: association?.historical === true }
}

const factSuffix = fact => fact.history ? `label-history:${fact.history.id}` :
  `comment:${commentId(fact.comment.id) ?? digestValue(fact.comment)}`
const clockOf = fact => fact?.history ? { original: fact.history.created, precision: 'instant' } :
  { original: fact?.comment.created ?? null, precision: fact?.comment.createdPrecision ?? 'instant' }

function eventForFact(observation, identity, context, chosen, independentOwner = context.independentOwner) {
  const { rawLabels, labels, outcome, facts } = context
  const gaps = [...timeGaps(observation, labels, facts, chosen), ...(chosen?.gaps ?? []),
    ...(Array.isArray(rawLabels) ? [] : [{ code: 'verification-labels-malformed', action: 'Read valid provider labels; retain raw membership.' }])]
  const eventTime = gaps.length || chosen?.at == null ? null : new Date(chosen.at).toISOString()
  const proof = { sourceId: observation.sourceId, sha256: digestValue(observation), commentId: chosen?.comment?.id ?? null,
    ...(chosen?.history ? { historyId: chosen.history.id } : {}) }
  const eventId = chosen && identity ? `rtt:${identity.site}:${identity.issueId}:${factSuffix(chosen)}` : null
  return { recordId: independentOwner ? eventId : observation.recordId ?? eventId, physicalRecordIds: independentOwner ? [] : [...(observation.physicalRecordIds ?? [])], eventId, identity, key: observation.issue.key, labels: [...labels], outcome,
    code: chosen?.parsed.code ?? (outcome === 'pass' ? null : 'unknown'), note: chosen?.parsed.note ?? '',
    eventTime, clock: clockOf(chosen), ...(chosen?.trace ? { trace: chosen.trace } : {}),
    observedAt: observation.observedAt ?? null, proofRefs: [proof], gaps, original: observation }
}

const newestFirst = facts => facts.toSorted((a, b) => (b.at ?? Infinity) - (a.at ?? Infinity))

export function verificationEvents(observation, identity, association) {
  const context = eventContext(observation, association)
  const matching = newestFirst(context.matching), latest = eventForFact(observation, identity, context, matching[0])
  // An older convenient fact cannot cure an ambiguous latest verification.
  if (latest.gaps.length) return [latest]
  const boundary = Math.max(-Infinity, ...context.facts.filter(fact => fact.parsed.outcome !== context.outcome)
    .map(fact => fact.at))
  return matching.filter(fact => fact.at > boundary).map((fact, index) =>
    index === 0 ? latest : eventForFact(observation, identity, context, fact, true))
}

export function verificationEvent(observation, identity) {
  const context = eventContext(observation)
  return eventForFact(observation, identity, context, newestFirst(context.matching)[0])
}

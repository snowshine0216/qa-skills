import { verificationInstant } from './event.mjs'
import { parseVerifyComment } from '../ai-verify.mjs'
import { issueAssociationProved } from './relevance.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

const unique = values => [...new Map(values.map(value => [JSON.stringify(value), value])).values()]
const textOf = body => typeof body === 'string' ? body : body?.text ??
  (Array.isArray(body?.content) ? body.content : []).map(textOf).join(body?.type === 'paragraph' ? '' : '\n')
export const assertedClock = event => verificationInstant(event.clock?.original, event.clock?.precision)
const observationTime = event => verificationInstant(event.observedAt, event.observedPrecision ?? event.original?.observedPrecision)
export const rawFactSignature = event => JSON.stringify([event.rawOutcome ?? event.outcome,
  Object.hasOwn(event, 'rawCode') ? event.rawCode : event.code, Object.hasOwn(event, 'rawNote') ? event.rawNote : event.note])
const providerId = value => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value) ? value :
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : null
const sameComment = (left, right) => providerId(left?.id) != null && providerId(left.id) === providerId(right?.id) &&
  verificationInstant(left.created, left.createdPrecision) === verificationInstant(right.created, right.createdPrecision) &&
  digestValue(left.body) === digestValue(right.body)

function selectedCommentProved(event) {
  const comment = event.original?.comments?.entries?.find(entry => entry.id != null &&
    event.eventId === `rtt:${event.identity.site}:${event.identity.issueId}:comment:${entry.id}`)
  return comment && verificationInstant(comment.created, comment.createdPrecision) === assertedClock(event)
}

function prefixRetained(partial, complete) {
  const before = partial.original, after = complete.original
  const comments = before.comments.entries.filter(comment => parseVerifyComment(textOf(comment.body)).ok)
  if (!comments.every(comment => after.comments.entries.some(candidate => sameComment(comment, candidate)))) return false
  const histories = before.history?.entries ?? []
  return histories.every(entry => Array.isArray(entry.items) && (entry.items.every(item =>
    !['labels', 'key'].includes(item?.field?.toLowerCase?.())) || (after.history?.entries ?? []).some(candidate =>
    candidate.id === entry.id && verificationInstant(candidate.created) === verificationInstant(entry.created) &&
    digestValue(candidate.items) === digestValue(entry.items))))
}

export function canRefinePartial(partial, complete) {
  const at = assertedClock(partial), older = observationTime(partial), newer = observationTime(complete)
  if (!issueAssociationProved(partial) || !issueAssociationProved(complete) || partial.eventId !== complete.eventId ||
    typeof partial.recordId !== 'string' || !partial.recordId || partial.recordId !== complete.recordId) return false
  if (partial.eventTime != null || at == null || at !== assertedClock(complete) ||
    at !== verificationInstant(complete.eventTime) || older == null || newer == null || newer <= older) return false
  if (!partial.gaps.some(gap => gap.code === 'comments-truncated') || partial.gaps.some(gap =>
    !['comments-truncated', 'current-key-ambiguous'].includes(gap.code)) ||
    complete.gaps.some(gap => gap.code !== 'current-key-ambiguous')) return false
  if (complete.original?.comments?.status !== 'complete' || complete.original.comments.terminalReached !== true ||
    [...(partial.acquisitionGaps ?? []), ...(complete.acquisitionGaps ?? [])].some(gap => gap.code === 'historical-label-association-unproven')) return false
  return rawFactSignature(partial) === rawFactSignature(complete) && selectedCommentProved(partial) &&
    selectedCommentProved(complete) && prefixRetained(partial, complete)
}

export function refinePartialCopies(copies) {
  const superseded = copies.filter(partial => copies.some(complete => canRefinePartial(partial, complete)))
  return copies.filter(copy => !superseded.includes(copy)).map(copy => {
    const prior = superseded.filter(partial => canRefinePartial(partial, copy))
    return { ...copy, originals: [...(copy.originals ?? [copy.original]), ...prior.flatMap(partial => partial.originals ?? [partial.original])],
      physicalRecordIds: [...new Set([...(copy.physicalRecordIds ?? []), ...prior.flatMap(partial => partial.physicalRecordIds ?? [])])],
      proofRefs: unique([...copy.proofRefs, ...prior.flatMap(partial => partial.proofRefs)]),
      acquisitionGaps: unique([...(copy.acquisitionGaps ?? []), ...prior.flatMap(partial => partial.acquisitionGaps ?? [])]) }
  })
}

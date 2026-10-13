import { meaningful, actualInstant } from '../review/contract.mjs'
import { validClock } from '../progress/contract.mjs'
import { validateSource } from '../progress/source.mjs'
import { digestValue } from '../evidence/codec.mjs'
import { inspectEvidence } from '../review/integrity.mjs'

export const eventTypes = ['discovery', 'human-send', 'acknowledgment', 'feedback', 'action', 'decision']
export async function validateEvent(event, saved, evidenceReader) {
  const { source, recordedAt, ...facts } = event ?? {}
  if (!eventTypes.includes(facts.type) || ![facts.eventId, facts.actor].every(meaningful) ||
    !validClock(facts.actualAt)) throw new Error('INVALID_COMMUNICATION_EVENT')
  validateSource(facts, source)
  if (actualInstant(facts.actualAt) && Date.parse(facts.actualAt) > Date.parse(source.asOf)) throw new Error('INVALID_EVENT_TIME')
  const concern = saved.snapshot.draft.concern
  if (digestValue(facts.concern) !== digestValue(concern)) throw new Error('IDENTITY_CONFLICT')
  const original = saved.history.find(item => item.revisionId === facts.draftRevision?.revisionId &&
    item.digest === facts.draftRevision?.digest && item.id === facts.draftRevision?.id)
  if (!original || !original.snapshot.draft) throw new Error('STALE_REVIEW')
  if (facts.supersedes && (!meaningful(facts.reason) || !saved.snapshot.events.some(item =>
    item.eventId === facts.supersedes && item.type === facts.type && item.draftFingerprint === digestValue(original.snapshot.draft)))) throw new Error('INVALID_EVENT_CORRECTION')
  const integrity = await inspectEvidence({ evidence: source.evidence }, evidenceReader)
  if (!integrity.valid) throw new Error('STALE_EVIDENCE')
  return { ...structuredClone(event), draftFingerprint: digestValue(original.snapshot.draft) }
}
export function eventProof(events, type, fingerprint) {
  const superseded = new Set(events.map(event => event.supersedes).filter(Boolean))
  const matching = events.filter(event => event.type === type && event.draftFingerprint === fingerprint && !superseded.has(event.eventId))
  if (matching.some(event => event.source.status !== 'complete')) return null
  const meanings = new Set(matching.map(({ eventId, source, recordedAt, draftFingerprint, supersedes, reason, ...facts }) => digestValue(facts)))
  if (meanings.size !== 1) return null
  const clocks = new Set(matching.filter(event => actualInstant(event.actualAt)).map(event => event.actualAt))
  if (clocks.size !== 1) return null
  return matching.findLast(event => actualInstant(event.actualAt))
}

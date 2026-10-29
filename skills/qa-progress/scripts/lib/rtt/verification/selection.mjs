import { verificationInstant } from './event.mjs'
import { identityKey } from './identity.mjs'
import { assertedClock, refinePartialCopies, rawFactSignature } from './proof-refinement.mjs'
import { issueAssociationProved, provedOutside, eventFamily } from './relevance.mjs'

export const eventSignature = event => JSON.stringify([identityKey(event.identity), event.eventTime, event.outcome, event.code, event.note])
const unique = values => [...new Map(values.map(value => [JSON.stringify(value), value])).values()]
const selectionGap = (code, issueKey) => ({ code, issueKey,
  action: 'Inspect retained competing attempts; provide unambiguous event/identity proof.' })

function combineCopies(copies) {
  const recordIds = [...new Set(copies.map(copy => copy.recordId))]
  return { ...copies[0], recordId: recordIds.length === 1 ? recordIds[0] : null, recordIds,
    physicalRecordIds: [...new Set(copies.flatMap(copy => copy.physicalRecordIds ?? []))],
    ownership: { state: recordIds.length === 1 ? 'single-record' : 'multiple-original-records', recordIds },
    originals: copies.flatMap(copy => copy.originals ?? [copy.original]),
    gaps: unique(copies.flatMap(copy => copy.gaps ?? [])),
    acquisitionGaps: unique(copies.flatMap(copy => copy.acquisitionGaps ?? [])),
    proofRefs: unique(copies.flatMap(copy => copy.proofRefs ?? [])) }
}

const flagged = (copies, code) => copies.map(copy => ({ ...copy,
  gaps: [...copy.gaps, selectionGap(code, identityKey(copy.identity))] }))
const equivalentFacts = copies => new Set(copies.map(eventSignature)).size === 1
const equivalentRaw = copies => new Set(copies.map(rawFactSignature)).size === 1

function resolveOwner(copies) {
  if (typeof copies[0].recordId !== 'string' || !copies[0].recordId.trim()) return flagged(copies, 'record-owner-unproven')
  if (equivalentFacts(copies) && equivalentRaw(copies)) return [combineCopies(copies)]
  if (copies.some(copy => copy.effective) && !equivalentFacts(copies)) return flagged(copies, 'owner-correction-state-ambiguous')
  const times = copies.map(copy => verificationInstant(copy.observedAt, copy.observedPrecision ?? copy.original?.observedPrecision))
  if (times.some(time => time == null)) return flagged(copies, 'event-revision-ambiguous')
  const latest = Math.max(...times), newest = copies.filter((_, index) => times[index] === latest)
  if (!equivalentFacts(newest) || !equivalentRaw(newest)) return flagged(copies, 'event-revision-conflict')
  return [{ ...combineCopies([...newest, ...copies.filter(copy => !newest.includes(copy))]),
    gaps: unique(newest.flatMap(copy => copy.gaps)) }]
}

function resolveOwners(copies) {
  const owners = [...new Set(copies.map(copy => copy.recordId))]
  const resolved = owners.flatMap(owner => resolveOwner(copies.filter(copy => copy.recordId === owner)))
  if (owners.length === 1) return resolved
  return equivalentFacts(resolved) ? [combineCopies(resolved)] : flagged(resolved, 'event-owner-conflict')
}

function resolveFamily(originals) {
  const copies = refinePartialCopies(originals)
  const clocks = originals.map(assertedClock).filter(clock => clock != null)
  const bindings = new Set(copies.map(copy => JSON.stringify([identityKey(copy.identity), copy.eventTime])))
  const identityConflict = copies.some(copy => copy.gaps.some(gap => gap.code.includes('identity') || gap.code === 'immutable-event-conflict'))
  if (new Set(clocks).size > 1 || bindings.size > 1 || identityConflict) return flagged(copies, 'immutable-event-conflict')
  return resolveOwners(copies)
}

export function eventCopies(events) {
  const ids = [...new Set(events.map(event => event.eventId))]
  return ids.flatMap(id => {
    const originals = events.filter(event => event.eventId === id).map(event => issueAssociationProved(event) ? event :
      { ...event, gaps: [...event.gaps, selectionGap('identity-event-mismatch', identityKey(event.identity))] })
    return id ? resolveFamily(originals) : originals
  })
}

export function selectIssue(events, key, window) {
  const same = events.filter(event => identityKey(event.identity) === key)
  const relevant = same.filter(event => !provedOutside(eventFamily(event, same), window))
  const possible = relevant.some(event => verificationInstant(event.eventTime) == null ||
    (event.gaps ?? []).some(gap => gap.code !== 'current-key-ambiguous'))
  if (possible) return { gap: selectionGap('latest-verification-unproven', key) }
  const inside = relevant.filter(event => verificationInstant(event.eventTime) >= verificationInstant(window.start) &&
    verificationInstant(event.eventTime) < verificationInstant(window.end))
  if (!inside.length) return {}
  const latest = Math.max(...inside.map(event => verificationInstant(event.eventTime)))
  const winners = inside.filter(event => verificationInstant(event.eventTime) === latest)
  if (winners.length !== 1) return { gap: selectionGap('latest-verification-tie', key) }
  return { selected: winners[0] }
}

export function effectiveEvent(event) {
  const raw = { rawOutcome: event.outcome, rawCode: event.code, rawNote: event.note }
  if (!event.effective) return { ...event, ...raw }
  const effective = event.effective
  if (effective.ownerRecordId !== event.recordId || !['pass', 'failed', 'blocked'].includes(effective.outcome)) {
    return { ...event, gaps: [...event.gaps, selectionGap('correction-owner-unproven', identityKey(event.identity))] }
  }
  return { ...event, ...raw, outcome: effective.outcome,
    code: effective.code === undefined ? (effective.outcome === event.outcome ? event.code : null) : effective.code,
    note: effective.note ?? event.note }
}

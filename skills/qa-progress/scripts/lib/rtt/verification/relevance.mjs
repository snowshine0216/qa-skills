import { verificationInstant } from './event.mjs'
import { identityKey } from './identity.mjs'

const outcomeOnly = new Set(['event-revision-ambiguous', 'event-revision-conflict',
  'verification-outcome-unsupported', 'event-owner-conflict', 'owner-correction-state-ambiguous', 'current-key-ambiguous'])

// A verification event is bound to one provider comment or, for legacy D1 passes, one label-history entry.
const proofKinds = ['comment', 'label-history']
const providerIssueId = value => typeof value === 'string' && /^[1-9]\d*$/.test(value) ? value :
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : null

export function issueAssociationProved(event) {
  if (typeof event.identity?.site !== 'string' || providerIssueId(event.identity.issueId) !== event.identity.issueId) return false
  const key = identityKey(event.identity)
  if (!key || typeof event.eventId !== 'string' || !proofKinds.some(kind => event.eventId.startsWith(`rtt:${key}:${kind}:`))) return false
  const original = event.original
  return (!original?.site || original.site === event.identity.site) &&
    (original?.issue == null || providerIssueId(original.issue.id) === event.identity.issueId)
}

export function provedOutside(family, window) {
  if (!family.length || family.some(event => !issueAssociationProved(event) ||
    (event.gaps ?? []).some(gap => !outcomeOnly.has(gap.code)))) return false
  const identities = new Set(family.map(event => identityKey(event.identity)))
  const instants = family.map(event => verificationInstant(event.eventTime))
  if (identities.size !== 1 || instants.some(instant => instant == null) || new Set(instants).size !== 1) return false
  return instants[0] < verificationInstant(window.start) || instants[0] >= verificationInstant(window.end)
}

export const eventFamily = (event, events) => events.filter(candidate => candidate.eventId === event.eventId)
export const localEventGaps = (event, events) => [...new Map([...event.gaps,
  ...eventFamily(event, events).flatMap(candidate => candidate.gaps)].map(gap => [JSON.stringify(gap), gap])).values()]

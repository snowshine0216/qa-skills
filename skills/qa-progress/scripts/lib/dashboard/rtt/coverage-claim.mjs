import { newYorkWallInstant } from '../../core/ny-time.mjs'
import { verificationInstant } from '../../rtt/verification/instant.mjs'
import { updatedSinceOf } from '../../rtt/verification/query.mjs'

// D6 (owner goal, 2026-11-04): a complete current-label RTT read proves day coverage for the population of issues
// that currently carry an RTT label, over its read window. Issues whose label was later removed are invisible to it;
// that limit is a card footnote, not a day status.
export const RTT_LABEL_POPULATION = 'rtt-current-label-verifications'
const complete = part => part?.status === 'complete' && part.terminalReached === true

// The claim is about membership: every search complete and terminal, no quarantined member. A member whose comments or
// history are incomplete is untimed by its own gap, which already keeps its day partial.
const readComplete = evidence => Array.isArray(evidence?.sources) && evidence.sources.length > 0 &&
  Array.isArray(evidence.observations) &&
  evidence.sources.every(source => complete(source.search) && Array.isArray(source.rejectedMembers) && !source.rejectedMembers.length)

// The read's lower bound: null for a full read, an instant for a bounded read, undefined when the sources disagree.
function readStart(sources) {
  const bounds = sources.map(source => updatedSinceOf(source.query))
  if (bounds.every(bound => bound == null)) return null
  if (bounds.some(bound => bound == null) || new Set(bounds).size !== 1) return undefined
  return newYorkWallInstant(bounds[0]) ?? undefined
}

// Pure: the D6 coverage claim one sealed RTT read makes, or null when it proves nothing.
export function rttLabelCoverageClaim(evidence, proof) {
  if (!readComplete(evidence)) return null
  const observed = verificationInstant(evidence.observedAt)
  const start = readStart(evidence.sources)
  if (observed == null || start === undefined || (start != null && start >= observed)) return null
  const observedAt = new Date(observed).toISOString()
  return { stream: 'rtt', populationKey: RTT_LABEL_POPULATION, read: 'complete', observedAt,
    window: { start: start == null ? null : new Date(start).toISOString(), end: observedAt, bounds: '[start,end)' },
    proofRefs: [{ path: proof.path, sha256: proof.sha256 }], limits: ['current-labels-only'] }
}

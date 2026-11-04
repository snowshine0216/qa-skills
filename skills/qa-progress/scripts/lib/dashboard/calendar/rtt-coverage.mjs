import { rttLabelCoverageClaim } from '../rtt/coverage-claim.mjs'
import { memoByIdentity } from '../pr-measures/identity-memo.mjs'

// D6: an RTT day is covered by the union of complete current-label reads. Coverage that stops inside the day says
// how far it reached ("Synced through"); a day no read reaches is "not synced", never an unknown gap.
const rttSources = sources => sources.filter(source => source?.envelope?.type === 'rtt-verification-evidence' &&
  source.envelope.rttEvidence)
// The claims depend only on the retained sources, so one calendar read computes them once, not once per day.
const claimsOf = memoByIdentity(sources => rttSources(sources).flatMap(source => {
  const claim = rttLabelCoverageClaim(source.envelope.rttEvidence, source)
  return claim ? [{ ...claim, sourceId: source.id }] : []
}))
const spanOf = claim => ({ start: claim.window.start == null ? -Infinity : Date.parse(claim.window.start),
  end: Date.parse(claim.window.end), claim })

// Pure: how far from `from` the spans reach without a hole.
function reachFrom(spans, from) {
  return spans.toSorted((left, right) => left.start - right.start)
    .reduce((reach, span) => span.start <= reach && span.end > reach ? span.end : reach, from)
}

const proofOf = spans => spans.map(({ claim }) => ({ sourceId: claim.sourceId, observedAt: claim.observedAt,
  window: claim.window, proofRefs: claim.proofRefs, limits: claim.limits }))

// Pure: the D6 day status, or null when no complete current-label read exists.
export function rttLabelCoverage(sources, day) {
  const spans = claimsOf(sources).map(spanOf)
  if (!spans.length) return null
  const reach = reachFrom(spans, day.start)
  const proof = proofOf(spans.filter(span => span.start < Math.min(reach, day.end) && span.end > day.start))
  if (reach >= day.end) return { status: 'complete', reason: 'CURRENT_LABEL_READ_COMPLETE', proof }
  if (reach > day.start) return { status: 'partial', reason: 'SYNCED_THROUGH', syncedThrough: new Date(reach).toISOString(), proof }
  return { status: 'not-synced', reason: 'NOT_SYNCED', action: 'Sync this range', proof: [] }
}

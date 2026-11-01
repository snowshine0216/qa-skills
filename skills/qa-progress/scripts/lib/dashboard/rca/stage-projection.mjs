import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { authoritativeInstant } from '../calendar/proof-time.mjs'
import { joinRcaStages, RCA_STAGES } from './stage-join.mjs'
const refEqual = (a, b) => canonicalJson(a) === canonicalJson(b)
const originalBound = (source, reference) => (source.envelope.inputs ?? []).some(input => refEqual(input, reference))
// Only the explicitly isolated internal harness supplies this envelope. No public adapter admits it.
function internalSources(sources) {
  return sources.filter(source => source.envelope?.type === 'rca-native-stage-fixture' &&
    source.envelope.rcaStageEvidence?.designation === 'Synthetic native-stage consumer fixture; no production authority')
}
function completeClaim(source, claim, stage, range) {
  const start = authoritativeInstant(claim.window?.start), end = authoritativeInstant(claim.window?.end)
  return claim.stage === stage && claim.population === 'rca-stage-events/v1' && claim.read === 'complete' &&
    claim.historicalCoverage === 'complete' && authoritativeInstant(claim.observedAt) != null &&
    claim.window?.timeZone === 'Asia/Shanghai' && claim.window?.bounds === '[start,end)' &&
    start != null && end != null && start <= Date.parse(range.start) && end >= Date.parse(range.end) &&
    claim.proofRefs?.length > 0 && claim.proofRefs.every(ref => originalBound(source, ref))
}
export function projectRcaStages({ sources, range }) {
  const originals = internalSources(sources)
  if (!originals.length) return { status: 'unavailable', unit: 'recorded stage events', events: [], excluded: [],
    reason: 'No authoritative four-stage source is installed. Candidates do not establish stage activity.',
    populations: Object.fromEntries(RCA_STAGES.map(stage => [stage, null])) }
  const events = originals.flatMap(source => source.envelope.rcaStageEvidence.events)
  const proofs = originals.flatMap(source => source.envelope.rcaStageEvidence.proofs.filter(proof => originalBound(source, proof.reference)))
  const joined = joinRcaStages({ events, proofs, range })
  const metrics = RCA_STAGES.map(stage => {
    const included = joined.eligible.filter(event => event.stage === stage)
    const unresolved = joined.excluded.filter(event => (event.alternatives ?? [event])
      .some(meaning => meaning.stage === stage && meaning.qualification !== 'OUTSIDE_EVENT_RANGE'))
    const complete = !unresolved.length && originals.some(source => source.envelope.rcaStageEvidence.coverage.some(claim => completeClaim(source, claim, stage, range)))
    return [stage, { value: complete ? included.length : null, retainedCount: included.length,
      status: complete ? included.length ? 'complete' : 'complete-empty' : 'partial', excluded: unresolved }]
  })
  return { status: 'synthetic', designation: 'Synthetic native-stage consumer fixture; no production authority',
    unit: joined.unit, populations: Object.fromEntries(metrics.map(([stage, metric]) => [stage, metric.value])),
    metrics: Object.fromEntries(metrics), events: joined.eligible, excluded: joined.excluded,
    reason: 'Internal consumer evidence only; no production stage acquisition is installed.' }
}

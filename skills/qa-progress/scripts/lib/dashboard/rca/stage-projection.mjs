import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { calendarRange } from '../calendar/dates.mjs'
import { stageCoverageForDay } from './stage-coverage.mjs'
import { joinRcaStages, RCA_STAGES } from './stage-join.mjs'
const refEqual = (a, b) => canonicalJson(a) === canonicalJson(b)
const originalBound = (source, reference) => (source.envelope.inputs ?? []).some(input => refEqual(input, reference))
// Only the explicitly isolated internal harness supplies this envelope. No public adapter admits it.
function internalSources(sources) {
  return sources.filter(source => source.envelope?.type === 'rca-native-stage-fixture' &&
    source.envelope.rcaStageEvidence?.designation === 'Synthetic native-stage consumer fixture; no production authority')
}
const unresolvedFor = (joined, stage) => joined.excluded.filter(event => (event.alternatives ?? [event])
  .some(meaning => meaning.stage === stage && meaning.qualification !== 'OUTSIDE_EVENT_RANGE'))
function coverageForSpan(originals, stage, days) {
  const coverage = days.map(({ date, range, joined }) => ({ date,
    ...stageCoverageForDay(originals, stage, range), nativeExcluded: unresolvedFor(joined, stage) }))
  const incomplete = coverage.find(day => day.status !== 'complete' || day.nativeExcluded.length)
  return { ...(coverage.length === 1 ? coverage[0] : {}),
    status: incomplete ? 'partial' : 'complete',
    reason: incomplete ? incomplete.nativeExcluded.length ? 'NATIVE_EVENT_UNRESOLVED' : incomplete.reason : 'SELECTED_DAYS_PROVEN',
    action: incomplete?.nativeExcluded.length ? 'Inspect each native alternative and its own stage, event time, linkage and proof.' : coverage[0]?.action,
    days: coverage }
}
export function projectRcaStages({ sources, range }) {
  const originals = internalSources(sources)
  if (!originals.length) return { status: 'unavailable', unit: 'recorded stage events', events: [], excluded: [],
    reason: 'No authoritative four-stage source is installed. Candidates do not establish stage activity.',
    populations: Object.fromEntries(RCA_STAGES.map(stage => [stage, null])) }
  const events = originals.flatMap(source => source.envelope.rcaStageEvidence.events)
  const proofs = originals.flatMap(source => source.envelope.rcaStageEvidence.proofs.filter(proof => originalBound(source, proof.reference)))
  const joined = joinRcaStages({ events, proofs, range })
  const days = range.days.map(date => {
    const selected = calendarRange(date, date)
    return { date, range: selected, joined: joinRcaStages({ events, proofs, range: selected }) }
  })
  const metrics = RCA_STAGES.map(stage => {
    const included = joined.eligible.filter(event => event.stage === stage)
    const unresolved = unresolvedFor(joined, stage)
    const coverage = coverageForSpan(originals, stage, days)
    const complete = !unresolved.length && coverage.status === 'complete'
    return [stage, { value: complete ? included.length : null, retainedCount: included.length,
      status: complete ? included.length ? 'complete' : 'complete-empty' : 'partial',
      reason: unresolved.length ? 'NATIVE_EVENT_UNRESOLVED' : coverage.reason, coverage, excluded: unresolved }]
  })
  return { status: 'synthetic', designation: 'Synthetic native-stage consumer fixture; no production authority',
    unit: joined.unit, populations: Object.fromEntries(metrics.map(([stage, metric]) => [stage, metric.value])),
    metrics: Object.fromEntries(metrics), events: joined.eligible, excluded: joined.excluded,
    reason: 'Internal consumer evidence only; no production stage acquisition is installed.' }
}

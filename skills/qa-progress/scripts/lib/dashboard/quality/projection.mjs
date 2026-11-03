import { retainedCorrectedCandidate } from './retained-candidate.mjs'
import { reconcileCandidates } from './reconcile.mjs'
import { candidateId } from './native.mjs'
import { candidateMeasure } from './measure.mjs'
import { calendarRange } from '../calendar/dates.mjs'
import { coverageForDay } from '../calendar/coverage.mjs'
export function retainedCandidates(records, sources) {
  return records.filter(record => record.kind === 'feature-candidate').map(record => {
    const revisions = record.sourceRevisions.filter(revision => record.selection.candidates.some(item => item.revision === revision.revision))
    const corrected = retainedCorrectedCandidate(record, sources)
    const candidate = corrected ?? revisions[0]?.item.candidate
    const bound = candidate && record.id === candidateId(candidate.namespace, candidate.run, candidate.id) && revisions.every(revision => sources.some(source =>
      source.id === revision.sourceId && source.path === revision.sourcePath && source.sha256 === revision.sourceSha256 &&
      source.envelope?.featureEvidence?.recordIds?.includes(record.id)))
    return { ...candidate, recordId: record.id, value: record.effectiveValue, rawValue: record.rawValue,
      code: !bound ? 'CANDIDATE_NATIVE_CAPTURE_REQUIRED' : record.selection.state === 'ambiguous' && !corrected ? 'CANDIDATE_OBSERVATION_AMBIGUOUS' : candidate.code,
      observedAt: record.observedAt, evidence: record.evidence, conflict: record.conflict,
      revisions: record.sourceRevisions, history: record.history }
  })
}
const within = (row, range) => row.firstRecordedAt && Date.parse(row.firstRecordedAt) >= Date.parse(range.start) && Date.parse(row.firstRecordedAt) < Date.parse(range.end)
function summary(rows, exclusions, complete, coverage = null) {
  const measure = candidateMeasure(rows)
  const qualifications = rows.filter(row => row.qualification).map(row => ({ id: row.recordId, code: row.qualification }))
  return { ...measure, status: complete && !exclusions.length && !qualifications.length && !measure.invalid ? rows.length ? 'complete' : 'complete-empty' : rows.length ? 'partial' : 'unknown',
    qualification: 'Retained eligible candidates; population completeness is independently qualified.',
    exclusions, qualifications, coverage, recordIds: rows.map(row => row.recordId) }
}
export function projectCandidateRange({ records, sources, range, featureRead = null }) {
  const candidates = reconcileCandidates(retainedCandidates(records, sources))
  const exclusions = [...candidates.filter(row => row.code).map(row => ({ id: row.recordId, code: row.code })),
    ...sources.flatMap(source => (source.envelope?.featureEvidence?.candidateGaps ?? []))]
  const eligible = candidates.filter(row => !row.code)
  const days = range.days.map(date => {
    const window = calendarRange(date, date)
    const coverage = coverageForDay(sources, { start: Date.parse(window.start), end: Date.parse(window.end) }, { stream: 'feature-testing', populationKey: 'feature-testing-candidates' })
    return { date, ...summary(eligible.filter(row => within(row, window)), exclusions, coverage.status === 'complete', coverage) }
  })
  return { sourceRead: featureRead, span: summary(eligible.filter(row => within(row, range)), exclusions, days.every(day => ['complete','complete-empty'].includes(day.status))),
    days, untimed: candidates.filter(row => !row.firstRecordedAt), qualified: candidates.filter(row => row.code) }
}

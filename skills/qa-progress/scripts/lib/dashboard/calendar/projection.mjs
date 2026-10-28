import { calendarRange } from './dates.mjs'
import { coverageForDay } from './coverage.mjs'
import { sourceQualification } from './source-qualification.mjs'

const recognizedOutcomes = new Set(['ai-verify-pass', 'ai-fix-confirmation',
  'ai-verify-failed', 'ai-verify-blocked'])

const supported = {
  id: 'rtt', name: 'RTT verification', metricId: 'rtt-outcomes',
  metric: 'Retained verification records', unit: 'retained verification records', status: 'supported',
}

const unavailable = [
  { id: 'script-fix', name: 'Script fix', unit: 'job TC outcomes',
    reason: 'Automatic job-outcome evidence is not installed.', next: '#1154' },
  { id: 'rca', name: 'RCA', unit: 'recorded stage events',
    reason: 'Candidate membership does not prove RCA stage events.', next: '#1141' },
  { id: 'feature-testing', name: 'Feature testing', unit: 'handled test cases',
    reason: 'Run/Summary and candidate attribution projections are not installed.', next: '#1155 / #1156' },
].map(area => ({ ...area, status: 'unavailable' }))

function outcomeComponents(records) {
  const counts = records.reduce((result, record) => ({ ...result,
    passed: result.passed + Number(['ai-verify-pass', 'ai-fix-confirmation'].includes(record.effectiveValue)),
    failed: result.failed + Number(record.effectiveValue === 'ai-verify-failed'),
    blocked: result.blocked + Number(record.effectiveValue === 'ai-verify-blocked'),
  }), { passed: 0, failed: 0, blocked: 0 })
  return { ...counts, denominator: counts.passed + counts.failed + counts.blocked }
}

function completenessBlocker(hasUntimed, excluded, unresolved) {
  if (hasUntimed) return 'UNTIMED_POPULATION_MEMBER'
  if (excluded.length) return 'TIMED_EXCLUDED_POPULATION_MEMBER'
  return unresolved.length ? 'UNRESOLVED_OUTCOME_MEMBER' : null
}

function rttDay(date, records, sources, hasUntimed) {
  const dayRange = calendarRange(date, date)
  const day = { start: Date.parse(dayRange.start), end: Date.parse(dayRange.end) }
  const timed = records.filter(record => record.stream === 'rtt' && record.eventTime &&
    Date.parse(record.eventTime) >= day.start && Date.parse(record.eventTime) < day.end)
  const eligible = timed.filter(record => record.eligibility?.state === 'included')
  const excluded = timed.filter(record => record.eligibility?.state !== 'included')
  const unresolved = eligible.filter(record => !recognizedOutcomes.has(record.effectiveValue))
  const components = outcomeComponents(eligible)
  const coverage = coverageForDay(sources, day)
  const blocker = completenessBlocker(hasUntimed, excluded, unresolved)
  const complete = coverage.status === 'complete' && !blocker
  const status = complete ? (components.denominator ? 'complete' : 'complete-empty') : coverage.status
  return {
    status: blocker && coverage.status === 'complete' ? 'partial' : status,
    reason: blocker && coverage.status === 'complete' ? blocker :
      components.denominator === 0 && complete ? 'ZERO_DENOMINATOR' : coverage.reason,
    retainedCount: components.denominator,
    numerator: components.passed,
    denominator: components.denominator,
    rate: complete && components.denominator ? components.passed / components.denominator : null,
    components: { passed: components.passed, failed: components.failed, blocked: components.blocked },
    recordIds: eligible.map(record => record.id).sort(),
    exclusions: excluded.map(record => ({ id: record.id, reason: record.eligibility?.reason })),
    unresolved: unresolved.map(record => ({ id: record.id,
      reason: 'No recognized effective verification outcome is recorded.' })),
    coverage,
  }
}

function spanSummary(days) {
  const components = days.reduce((sum, day) => ({
    passed: sum.passed + day.rtt.components.passed,
    failed: sum.failed + day.rtt.components.failed,
    blocked: sum.blocked + day.rtt.components.blocked,
  }), { passed: 0, failed: 0, blocked: 0 })
  const denominator = components.passed + components.failed + components.blocked
  const complete = days.every(day => ['complete', 'complete-empty'].includes(day.rtt.status))
  return { status: complete ? 'complete' : 'qualified', retainedCount: denominator,
    numerator: components.passed, denominator, rate: complete && denominator ? components.passed / denominator : null,
    components }
}

export function projectCalendar({ records, sources, range }) {
  const untimed = records.filter(record => record.stream === 'rtt' && !record.eventTime)
  const days = range.days.map(date => ({ date, rtt: rttDay(date, records, sources, untimed.length > 0) }))
  return {
    schema: 'qa-progress-calendar-query/v1',
    range,
    mode: days.length === 1 ? 'single-day' : 'multi-day',
    areas: [supported, ...unavailable],
    span: { rtt: spanSummary(days) },
    days,
    untimed,
    sources: sources.map(source => ({ ...source, qualification: sourceQualification(source) })),
  }
}

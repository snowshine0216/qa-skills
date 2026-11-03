import { retainedViews } from './views.mjs'
import { calendarRange } from '../calendar/dates.mjs'
import { coverageForDay } from '../calendar/coverage.mjs'
import { candidateQuality } from './candidate-quality.mjs'
const keys = ['pass', 'fail', 'blocked', 'notRun', 'total']
const population = { stream: 'feature-testing', populationKey: 'feature-testing-execution-runs' }
const within = (execution, range) => execution.startedAt && Date.parse(execution.startedAt) >= Date.parse(range.start) && Date.parse(execution.startedAt) < Date.parse(range.end)
function components(executions, complete) {
  if (!executions.length && !complete) return null
  const sums = Object.fromEntries(keys.map(key => [key, executions.reduce((sum, execution) => sum + BigInt(execution.tc[key]), 0n)]))
  if (Object.values(sums).some(value => value > BigInt(Number.MAX_SAFE_INTEGER))) return null
  const counts = Object.fromEntries(keys.map(key => [key, Number(sums[key])]))
  return { ...counts, handled: counts.total - counts.notRun }
}
function summary(executions, complete, exclusions, coverage = null) {
  const usable = executions.filter(execution => !execution.code)
  const recorded = components(usable, complete), exhaustive = complete && recorded !== null
  return { status: exhaustive ? usable.length ? 'complete' : 'complete-empty' : usable.length ? 'partial' : 'unknown',
    reason: usable.length && !recorded ? 'FEATURE_TC_TOTAL_UNSAFE' : exclusions.length ? 'FEATURE_EVIDENCE_QUALIFIED' : coverage?.reason ?? 'COVERAGE_UNPROVEN',
    recorded, finished: components(usable.filter(execution => execution.runState === 'finished'), complete || usable.length > 0),
    inProgress: components(usable.filter(execution => ['running', 'paused'].includes(execution.runState)), complete || usable.length > 0),
    runs: { eligible: usable.length, finished: usable.filter(execution => execution.runState === 'finished').length,
      running: usable.filter(execution => execution.runState === 'running').length, paused: usable.filter(execution => execution.runState === 'paused').length },
    completeTotal: exhaustive ? recorded : null, candidateQuality: candidateQuality(usable), executions, exclusions, coverage,
    recordIds: [...new Set(usable.flatMap(execution => execution.recordIds))].sort(),
    meaning: 'Run-start cohorts with current retained recorded progress; TC components and run states use separate units.' }
}
export function projectFeatureRange({ records, sources, range, featureRead = null }) {
  const { executions, exclusions } = retainedViews(records, sources)
  const days = range.days.map(date => {
    const window = calendarRange(date, date)
    const coverage = coverageForDay(sources, { start: Date.parse(window.start), end: Date.parse(window.end) }, population)
    const selected = executions.filter(execution => within(execution, window))
    const complete = coverage.status === 'complete' && !exclusions.length && !executions.some(execution => !execution.startedAt)
    return { date, ...summary(selected, complete, exclusions, coverage) }
  })
  return { sourceRead: featureRead, span: summary(executions.filter(execution => within(execution, range)),
    days.every(day => ['complete', 'complete-empty'].includes(day.status)), exclusions), days,
    untimed: executions.filter(execution => !execution.startedAt) }
}

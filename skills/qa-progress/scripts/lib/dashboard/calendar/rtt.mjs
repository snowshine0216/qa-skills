import { projectRttRange } from '../../rtt/verification/range.mjs'
import { retainedRttEvents } from '../rtt/retained.mjs'
import { coverageForDay } from './coverage.mjs'
import { calendarRange } from './dates.mjs'

const currentUntimedProof = event => !event.eventTime &&
  !['superseded-partial-proof', 'outside-range'].includes(event.selection)
const components = value => ({ passed: value.pass, failed: value.failed, blocked: value.blocked })
function summary(value, complete, extra = {}) {
  const denominator = value.pass + value.failed + value.blocked
  return { status: complete ? denominator ? 'complete' : 'complete-empty' : 'qualified',
    retainedCount: denominator, numerator: value.pass, denominator,
    rate: complete && denominator ? value.pass / denominator : null, components: components(value),
    notReproducible: value.notReproducible, ...extra }
}
export function calendarRtt({ records, sources, range }) {
  const projection = projectRttRange({ events: retainedRttEvents(records, sources), window: range })
  const unprovedIdentity = projection.details.some(event => !event.identity)
  const untimed = records.filter(record => record.stream === 'rtt' &&
    projection.details.some(event => event.recordId === record.id && currentUntimedProof(event)))
  const days = projection.days.map(point => {
    const day = calendarRange(point.date, point.date)
    const coverage = coverageForDay(sources, { start: Date.parse(day.start), end: Date.parse(day.end) })
    const qualified = projection.gaps.length || unprovedIdentity || untimed.length
    const complete = coverage.status === 'complete' && !qualified
    const exclusions = projection.details.filter(event => ['qualified', 'identity-unproven', 'untimed'].includes(event.selection))
      .map(event => ({ id: event.recordId, reason: event.gaps.map(gap => gap.code).join(', ') }))
    return { date: point.date, rtt: summary(point.components, complete, {
      status: complete ? point.recordIds.length ? 'complete' : 'complete-empty' : coverage.status === 'complete' ? 'partial' : coverage.status,
      reason: qualified ? untimed.length ? 'UNTIMED_POPULATION_MEMBER' : 'LATEST_VERIFICATION_UNPROVEN' :
        complete && !point.recordIds.length ? 'ZERO_DENOMINATOR' : coverage.reason,
      recordIds: [...new Set(point.recordIds)].sort(), reasons: point.reasons, exclusions, unresolved: [], coverage }) }
  })
  return { projection, days, untimed, span: summary(projection.components,
    days.every(day => ['complete', 'complete-empty'].includes(day.rtt.status)), {
      recordIds: [...new Set(projection.selectedIssues.flatMap(event => event.recordIds ?? [event.recordId]))].sort(),
      reasons: projection.reasons, meaning: projection.meaning, completeTotal: null }) }
}

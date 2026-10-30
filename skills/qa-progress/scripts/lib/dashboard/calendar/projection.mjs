import { calendarRtt } from './rtt.mjs'
import { sourceQualification } from './source-qualification.mjs'

const supported = {
  id: 'rtt', name: 'RTT verification', metricId: 'rtt-outcomes',
  metric: 'Latest verification per issue in the selected range', unit: 'qualifying issues in selected range', status: 'supported',
}

const unavailable = [
  { id: 'script-fix', name: 'Script fix', unit: 'job TC outcomes',
    reason: 'Automatic job-outcome evidence is not installed.', next: '#1154' },
  { id: 'rca', name: 'RCA', unit: 'recorded stage events',
    reason: 'Candidate membership does not prove RCA stage events.', next: '#1141' },
  { id: 'feature-testing', name: 'Feature testing', unit: 'handled test cases',
    reason: 'Run/Summary and candidate attribution projections are not installed.', next: '#1155 / #1156' },
].map(area => ({ ...area, status: 'unavailable' }))

export function projectCalendar({ records, sources, range }) {
  const { projection, days, untimed, span } = calendarRtt({ records, sources, range })
  return {
    schema: 'qa-progress-calendar-query/v1',
    range,
    mode: days.length === 1 ? 'single-day' : 'multi-day',
    areas: [supported, ...unavailable],
    span: { rtt: span },
    rtt: projection,
    days,
    untimed,
    sources: sources.map(source => ({ ...source, qualification: sourceQualification(source) })),
  }
}

import { expect, it } from 'vitest'
import { normalizeSourceCoverage, coverageForDay } from '../../lib/dashboard/calendar/coverage.mjs'

const day = { start: Date.parse('2026-10-26T16:00:00Z'), end: Date.parse('2026-10-27T16:00:00Z') }

it.each([
  ['null coverage', null],
  ['unknown coverage entry', [{ state: 'complete' }, null]],
  ['unsupported report state', { state: 'finished' }],
  ['unsupported report quality', { state: 'complete', quality: 100 }],
  ['saved report metrics', { state: 'complete', metrics: { succeeded: 8 } }],
  ['window without population', { state: 'complete', window: { start: '2026-10-26T16:00:00Z' } }],
  ['complete read without history', { read: 'complete', historicalCoverage: 'partial' }],
])('keeps healthy retained evidence but rejects %s as complete population proof', (_name, coverage) => {
  const source = { id: 'legacy', coverage: normalizeSourceCoverage({ coverage }) }
  expect(coverageForDay([source], day)).toMatchObject({ status: 'unknown', reason: 'COVERAGE_UNPROVEN' })
})

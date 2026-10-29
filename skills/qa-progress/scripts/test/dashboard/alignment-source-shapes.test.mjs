import { expect, it } from 'vitest'
import { normalizeSourceCoverage } from '../../lib/dashboard/calendar/coverage.mjs'

it.each([
  ['empty object', {}],
  ['mixed array', [null, false, 'unsupported', []]],
  ['scalar complete state', { state: 'complete' }],
  ['complete stream summary', [{ id: 'rtt', state: 'complete', handled: 10 }]],
])('retains %s without promoting its shape into exhaustive calendar coverage', (_name, coverage) => {
  const normalized = normalizeSourceCoverage({ coverage, window: {
    start: '2026-10-26T16:00:00Z', end: '2026-10-27T16:00:00Z',
  } })
  expect(normalized).toMatchObject({ schema: 'qa-progress-calendar-coverage/v1', claims: [],
    diagnostics: [{ code: 'historical-population-unproven' }] })
})

import { expect, it } from 'vitest'
import { normalizeSourceCoverage } from '../../lib/dashboard/calendar/coverage.mjs'
import { calendarRange } from '../../lib/dashboard/calendar/dates.mjs'
import { projectCalendar } from '../../lib/dashboard/calendar/projection.mjs'

it('keeps stale retained source diagnostics visible when the selected dates contain no records', () => {
  const source = { id: 'feature-labels-20261026', path: 'retained/feature.json', sha256: 'a'.repeat(64),
    updatedAt: '2026-10-26T04:33:17Z', coverage: null }
  const retained = { ...source, coverage: normalizeSourceCoverage(source) }
  const result = projectCalendar({ records: [], sources: [retained],
    range: calendarRange('2026-11-01', '2026-11-01') })

  expect(result.days[0].rtt).toMatchObject({ status: 'unknown', retainedCount: 0 })
  expect(result.sources[0]).toMatchObject({ id: 'feature-labels-20261026',
    coverage: { diagnostics: [{ code: 'coverage-contract-unrecognized' }] } })
})

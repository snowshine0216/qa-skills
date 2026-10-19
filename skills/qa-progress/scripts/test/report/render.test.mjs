import { expect, test } from 'vitest'
import { composeWeeklyReport } from '../../lib/report/compose.mjs'
import { renderWeeklyReport } from '../../lib/report/render.mjs'
import { weekClosedBy } from '../../lib/report/weekly.mjs'

const emptyWeek = () => composeWeeklyReport({ week: weekClosedBy('2026-10-19T00:00:00+08:00'), taskEvents: [], inventories: [] })
const partialCost = { state: 'partial', value: 0.004, numerator: 0.004, denominator: 1, n: 2, currency: 'USD',
  coverage: { withValue: 1, acceptedFixes: 2 } }

test('N3/N5 a partial sub-cent cost renders with its precision, the partial label and coverage', () => {
  const report = emptyWeek()
  const markdown = renderWeeklyReport({ ...report, trackA: { ...report.trackA, metrics: { ...report.trackA.metrics,
    costPerAcceptedFix: partialCost } } })
  expect(markdown).toContain('| Cost per accepted fix (USD) | 0.004 (partial) | 2 | 0.004 / 1 | 1/2 |')
})

test('N3 costs of a cent or more keep two decimals; a full-coverage figure is plain', () => {
  const report = emptyWeek()
  const cost = { ...partialCost, state: 'available', value: 0.4234, numerator: 0.8468, denominator: 2, coverage: { withValue: 2, acceptedFixes: 2 } }
  const markdown = renderWeeklyReport({ ...report, trackA: { ...report.trackA, metrics: { ...report.trackA.metrics, costPerAcceptedFix: cost } } })
  expect(markdown).toContain('| Cost per accepted fix (USD) | 0.42 | 2 | 0.85 / 2 | 2/2 |')
})

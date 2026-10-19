import { afterEach, expect, test } from 'vitest'
import { gatedFix, lateStart, openFix, reportSpace } from './fixtures/weekly.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const space = () => { const created = reportSpace(); spaces.push(created); return created }

const EMPTY_WEEK = `# QA progress weekly report: 2026-10-12 → 2026-10-19

As of 2026-10-19 00:00 UTC+8 · complete week · baseline period: no targets and no verdicts before 2027-01-04.

## Track A

No qualifying events.

3/3 gate: started 0 · qualified 0 · unresolved 0 · pending 0

| Metric | Value | n | Numerator / denominator | Coverage |
|---|---|---|---|---|
| Fix success rate | unavailable (no verdict source) | 0 | – / 0 | – |
| Accepted only | unavailable (no verdict source) | 0 | – | – |
| Turns to success | unavailable (no verdict source) | 0 | – | – |
| User turns per accepted fix | unavailable (no verdict source) | 0 | – | – |
| Tokens per accepted fix | unavailable (no verdict source) | 0 | – | – |
| Cost per accepted fix (USD) | unavailable (no verdict source) | 0 | – | – |
| Tool calls per attempt | unavailable (no tool-call source) | 0 | – | – |
| False-fix rate | unavailable (no agent_claimed_success source) | 0 | – | – |
| Success by root cause | unavailable (no verdict source) | 0 | – | – |

## Trend

| Week | Fix tasks | Fix success rate | Turns to success | Cost per accepted fix (USD) | False-fix rate |
|---|---|---|---|---|---|
| 2026-09-14 → 2026-09-21 | 0 | unavailable | unavailable | unavailable | unavailable |
| 2026-09-21 → 2026-09-28 | 0 | unavailable | unavailable | unavailable | unavailable |
| 2026-09-28 → 2026-10-05 | 0 | unavailable | unavailable | unavailable | unavailable |
| 2026-10-05 → 2026-10-12 | 0 | unavailable | unavailable | unavailable | unavailable |
| 2026-10-12 → 2026-10-19 (this week) | 0 | unavailable | unavailable | unavailable | unavailable |

## P0/P1 evidence

- Record completeness: unavailable (no safety-scan source; no verdict source); rerun batch 0/0, usage 0/0.
- Verdicts: unavailable (no verdict source); P1 needs 50–100 fix records with verdicts.

## Blockers

- Source customer-rca: not-read.
`

test('R-T11-08 golden: an empty week says "no qualifying events" and keeps every unavailable row visible', async () => {
  const result = await space().report('2026-10-19T00:00:00+08:00')
  expect(result).toMatchObject({ exitCode: 0, operation: 'report' })
  expect(result.report.evalReport).toMatchObject({ schema: 'qa-progress/eval-report/v1', headline: 'no qualifying events',
    period: { kind: 'week', partial: false } })
  expect(result.report.markdown).toBe(EMPTY_WEEK)
})

test('R-T11-08 Friday partial: the week to date shows the 3/3 gate, unavailable verdict metrics, evidence and blockers', async () => {
  const s = space()
  await s.record([...gatedFix('HomeGrid', 14), ...openFix('ShareDialog', 15), ...gatedFix('EarlierWeek', '07')])
  const { report } = await s.report('2026-10-16T16:00:00+08:00', { now: '2026-10-16T16:05:00+08:00' })
  expect(report.period).toMatchObject({ start: '2026-10-12T00:00:00+08:00', partial: true, cutoff: '2026-10-16T16:00:00+08:00' })
  expect(report.markdown).toContain('As of 2026-10-16 16:00 UTC+8 · partial week')
  expect(report.evalReport.trackA.gate).toEqual({ started: 2, qualified: 1, unresolved: 0, pending: 1 })
  expect(report.evalReport.trackA.metrics.costPerAcceptedFix).toMatchObject({ state: 'unavailable', reason: 'no verdict source' })
  expect(report.evalReport.evidence.completeness).toMatchObject({ fixTasks: 2, rerunBatch: 1, usage: 0,
    complete: { state: 'unavailable', reasons: ['no safety-scan source', 'no verdict source'] } })
  expect(report.evalReport.blockers).toEqual([
    { kind: 'source', sourceId: 'customer-rca', status: 'not-read', freshness: 'unknown' },
    { kind: 'pending-reviews', count: 2 },
    { kind: 'usage-unavailable', measure: 'cost-usd', missing: 2, of: 2 },
    { kind: 'usage-unavailable', measure: 'turns', missing: 1, of: 2 },
    { kind: 'usage-unavailable', measure: 'user-turns', missing: 2, of: 2 },
    { kind: 'usage-unavailable', measure: 'tokens', missing: 1, of: 2 }])
  expect(report.markdown).toContain('- Usage unavailable: cost-usd for 2 of 2 fix tasks.')
  expect(report.evalReport.trend.map(row => [row.period.start.slice(0, 10), row.fixTasks])).toEqual([
    ['2026-09-14', 0], ['2026-09-21', 0], ['2026-09-28', 0], ['2026-10-05', 1], ['2026-10-12', 2]])
})

test('R-T11-08 the snapshot is frozen at the cutoff, immutable and read back', async () => {
  const s = space()
  await s.record(gatedFix('HomeGrid', 14))
  const first = (await s.report('2026-10-16T16:00:00+08:00', { now: '2026-10-16T16:05:00+08:00' })).report
  expect(first.save).toMatchObject({ readback: true, replay: false })
  expect((await s.readStored(first.reportId)).snapshot).toMatchObject({ type: 'report', markdown: first.markdown,
    evalReport: first.evalReport })

  await s.record([lateStart('AfterCutoff', '2026-10-16T17:00:00+08:00', '2026-10-16T17:00:00+08:00')])
  const rerun = (await s.report('2026-10-16T16:00:00+08:00', { now: '2026-10-17T09:00:00+08:00' })).report
  expect(rerun).toMatchObject({ reportId: first.reportId, save: { replay: true, readback: true } })

  await s.record([lateStart('LateRecorded', '2026-10-16T12:00:00+08:00', '2026-10-17T10:00:00+08:00')])
  const restated = (await s.report('2026-10-16T16:00:00+08:00', { now: '2026-10-17T11:00:00+08:00' })).report
  expect(restated.reportId).not.toBe(first.reportId)
  expect(restated.evalReport.trackA.gate.started).toBe(2)
  const original = await s.readStored(first.reportId)
  expect(original.history).toHaveLength(1)
  expect(original.snapshot.markdown).toBe(first.markdown)
})

test('R-T11-08 report needs --period week and --as-of, and refuses a cutoff after now', async () => {
  const s = space()
  const input = { actor: 'qa-progress-reporter', now: '2026-10-19T09:00:00+08:00', sources: [{ sourceId: 'customer-rca' }] }
  expect(await s.cli(['report', '--input', input, '--fixture-root', s.store, '--as-of', '2026-10-19T00:00:00+08:00']))
    .toMatchObject({ exitCode: 1, error: 'INVALID_OPTIONS' })
  expect(await s.cli(['report', '--input', input, '--fixture-root', s.store, '--period', 'week']))
    .toMatchObject({ exitCode: 1, error: 'INVALID_OPTIONS' })
  expect(await s.report('2026-10-19T00:00:00+08:00', { period: 'month' })).toMatchObject({ exitCode: 1, error: 'INVALID_OPTIONS' })
  expect(await s.cli(['status', '--input', { asOf: '2026-10-19T00:00:00+08:00' }, '--fixture-root', s.store,
    '--as-of', '2026-10-19T00:00:00+08:00'])).toMatchObject({ exitCode: 1, error: 'INVALID_OPTIONS' })
  expect(await s.report('2026-10-20T00:00:00+08:00')).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  expect(await s.report('2026-10-19T00:00:00+08:00', { sources: 'all' })).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
})

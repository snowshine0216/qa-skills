import { afterEach, expect, test } from 'vitest'
import { collectRequest } from '../collection/fixtures/workspace.mjs'
import { failedSecondPagePackage, firstCapturePackage } from '../collection/fixtures/jira-package.mjs'
import { candidateFix, gatedFix, lateStart, meteredFix, openFix, reportSpace, rerunBatch } from './fixtures/weekly.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const space = () => { const created = reportSpace(); spaces.push(created); return created }

const EMPTY_WEEK = `# QA progress weekly report: 2026-10-12 → 2026-10-19

As of 2026-10-19 00:00 UTC+8 · complete week · partial capture (capture began 2026-10-15) · baseline period: no targets and no verdicts before 2027-01-04.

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
| 2026-09-14 → 2026-09-21 | not captured | not captured | not captured | not captured | not captured |
| 2026-09-21 → 2026-09-28 | not captured | not captured | not captured | not captured | not captured |
| 2026-09-28 → 2026-10-05 | not captured | not captured | not captured | not captured | not captured |
| 2026-10-05 → 2026-10-12 | not captured | not captured | not captured | not captured | not captured |
| 2026-10-12 → 2026-10-19 (this week, partial capture) | 0 | unavailable | unavailable | unavailable | unavailable |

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
  await s.record([...gatedFix('HomeGrid', 14), ...openFix('ShareDialog', 15)])
  const { report } = await s.report('2026-10-16T16:00:00+08:00', { now: '2026-10-16T16:05:00+08:00' })
  expect(report.period).toMatchObject({ start: '2026-10-12T00:00:00+08:00', partial: true, cutoff: '2026-10-16T16:00:00+08:00' })
  expect(report.markdown).toContain('As of 2026-10-16 16:00 UTC+8 · partial week')
  expect(report.evalReport.trackA.gate).toEqual({ started: 2, qualified: 1, unresolved: 0, pending: 1 })
  expect(report.evalReport.trackA.metrics.costPerAcceptedFix).toMatchObject({ state: 'unavailable', reason: 'no verdict source' })
  expect(report.evalReport.evidence.completeness).toMatchObject({ fixTasks: 2, rerunBatch: 1, usage: 0,
    complete: { state: 'unavailable', reasons: ['no safety-scan source', 'no verdict source'] } })
  expect(report.evalReport.blockers).toEqual([
    { kind: 'source', sourceId: 'customer-rca', status: 'not-read', freshness: 'unknown' },
    { kind: 'pending-reviews', count: 1 },
    { kind: 'usage-unavailable', measure: 'cost-usd', missing: 2, of: 2 },
    { kind: 'usage-unavailable', measure: 'turns', missing: 1, of: 2 },
    { kind: 'usage-unavailable', measure: 'user-turns', missing: 2, of: 2 },
    { kind: 'usage-unavailable', measure: 'tokens', missing: 1, of: 2 }])
  expect(report.markdown).toContain('- Usage unavailable: cost-usd for 2 of 2 fix tasks.')
  expect(report.evalReport.trend.map(row => [row.period.start.slice(0, 10), row.capture === 'not-captured' ? 'not captured' : row.fixTasks]))
    .toEqual([['2026-09-14', 'not captured'], ['2026-09-21', 'not captured'], ['2026-09-28', 'not captured'],
      ['2026-10-05', 'not captured'], ['2026-10-12', 2]])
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
  expect(restated.evalReport).toMatchObject({ restates: first.reportId, trackA: { gate: { started: 2 } } })
  expect(restated.markdown).toContain(`Restates report ${first.reportId}: evidence recorded late, before this cutoff.`)
  expect(first.evalReport).toMatchObject({ restates: null, original: first.reportId })
  expect(restated.evalReport.original).toBe(first.reportId)
  const restatedAgain = (await s.report('2026-10-16T16:00:00+08:00', { now: '2026-10-17T12:00:00+08:00' })).report
  expect(restatedAgain).toMatchObject({ reportId: restated.reportId, save: { replay: true }, evalReport: { restates: first.reportId } })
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

test('B1 sources are read as of the cutoff: a collect after it leaves the snapshot unchanged', async () => {
  const s = space()
  expect((await s.collect(collectRequest('2026-10-16T10:00:00+08:00', { sources: [{ sourceId: 'customer-rca' }] }),
    firstCapturePackage())).exitCode).toBe(0)
  const first = (await s.report('2026-10-16T16:00:00+08:00', { now: '2026-10-16T16:05:00+08:00' })).report
  expect(first.evalReport.blockers.filter(item => item.kind === 'source')).toEqual([])
  await s.collect(collectRequest('2026-10-16T18:00:00+08:00', { sources: [{ sourceId: 'customer-rca' }] }), failedSecondPagePackage())
  const rerun = (await s.report('2026-10-16T16:00:00+08:00', { now: '2026-10-17T09:00:00+08:00' })).report
  expect(rerun).toMatchObject({ reportId: first.reportId, save: { replay: true } })
})

test('N2 the as-of is normalised: the same instant in another offset gives the same snapshot', async () => {
  const s = space()
  const local = (await s.report('2026-10-19T00:00:00+08:00')).report
  const utc = (await s.report('2026-10-18T16:00:00Z')).report
  expect(local.period.cutoff).toBe('2026-10-19T00:00:00+08:00')
  expect(utc).toMatchObject({ reportId: local.reportId, save: { replay: true }, period: { cutoff: '2026-10-19T00:00:00+08:00' } })
})

test('N5 a rerun batch timed after the cutoff does not count for an earlier task', async () => {
  const s = space()
  await s.record([...candidateFix('HomeGrid', 14), rerunBatch('HomeGrid', '2026-10-16T17:00:00+08:00')])
  const { report } = await s.report('2026-10-16T16:00:00+08:00', { now: '2026-10-16T17:30:00+08:00' })
  expect(report.evalReport.trackA.gate).toEqual({ started: 1, qualified: 0, unresolved: 0, pending: 1 })
  expect(report.evalReport.evidence.completeness.rerunBatch).toBe(0)
})

test('N4 trend weeks after capture began show their counts; earlier weeks read not captured', async () => {
  const s = space()
  await s.record([...gatedFix('LastWeek', 16), ...openFix('ThisWeek', 20)])
  const { report } = await s.report('2026-10-26T00:00:00+08:00', { now: '2026-10-26T09:00:00+08:00' })
  expect(report.evalReport.trend.map(row => [row.period.start.slice(0, 10), row.capture === 'not-captured' ? 'not captured' : row.fixTasks]))
    .toEqual([['2026-09-21', 'not captured'], ['2026-09-28', 'not captured'], ['2026-10-05', 'not captured'],
      ['2026-10-12', 1], ['2026-10-19', 1]])
  expect(report.markdown).toContain('| 2026-10-12 → 2026-10-19 (partial capture) | 1 | unavailable | unavailable | unavailable | unavailable |')
  expect(report.evalReport.trend.map(row => row.capture)).toEqual(['not-captured', 'not-captured', 'not-captured', 'partial', 'full'])
})

const CUTOFF = '2026-10-16T16:00:00+08:00'
async function restateWithLateEvidence(s, label, now) {
  await s.record([lateStart(label, '2026-10-16T12:00:00+08:00', now)])
  return (await s.report(CUTOFF, { now })).report
}

test('B-1 restatements form one linear chain A→B→C→D even when run clocks go backwards or tie', async () => {
  const s = space()
  await s.record(gatedFix('HomeGrid', 14))
  const a = (await s.report(CUTOFF, { now: '2026-10-18T09:00:00+08:00' })).report
  const b = await restateWithLateEvidence(s, 'LateB', '2026-10-17T09:00:00+08:00')
  const c = await restateWithLateEvidence(s, 'LateC', '2026-10-17T10:00:00+08:00')
  const d = await restateWithLateEvidence(s, 'LateD', '2026-10-17T10:00:00+08:00')
  expect([a, b, c, d].map(item => [item.evalReport.restates, item.evalReport.original])).toEqual([
    [null, a.reportId], [a.reportId, a.reportId], [b.reportId, a.reportId], [c.reportId, a.reportId]])
  expect(d.markdown).toContain(`Restates report ${c.reportId}: evidence recorded late, before this cutoff.`)
})

test('B-1 with every run at the same clock the chain still restates its head', async () => {
  const s = space()
  const now = '2026-10-17T09:00:00+08:00'
  const a = (await s.report(CUTOFF, { now })).report
  const b = await restateWithLateEvidence(s, 'LateB', now)
  const c = await restateWithLateEvidence(s, 'LateC', now)
  expect([b.evalReport.restates, c.evalReport.restates]).toEqual([a.reportId, b.reportId])
  const again = (await s.report(CUTOFF, { now })).report
  expect(again).toMatchObject({ reportId: c.reportId, save: { replay: true }, evalReport: { restates: b.reportId } })
})

test('N-1 the receipt is read at the revision the inventory pins, not a later one', async () => {
  const s = space()
  await s.collect(collectRequest('2026-10-16T10:00:00+08:00', { sources: [{ sourceId: 'customer-rca' }] }), firstCapturePackage())
  const first = (await s.report(CUTOFF, { now: '2026-10-16T16:05:00+08:00' })).report
  const [source] = first.evalReport.sources
  expect(source).toMatchObject({ sourceId: 'customer-rca', status: 'complete', receipt: { status: 'complete' } })
  await s.appendRevision(source.receipt.id, snapshot => ({ ...snapshot, status: 'failed' }))
  const rerun = (await s.report(CUTOFF, { now: '2026-10-17T09:00:00+08:00' })).report
  expect(rerun).toMatchObject({ reportId: first.reportId, save: { replay: true } })
  expect(rerun.evalReport.sources[0].receipt).toEqual(source.receipt)
})

test('N-3 a task in a not-captured week stays hidden everywhere', async () => {
  const s = space()
  await s.record(candidateFix('BeforeCapture', '07'))
  const { report } = await s.report(CUTOFF, { now: '2026-10-16T16:05:00+08:00' })
  expect(report.evalReport.trend.find(row => row.period.start.startsWith('2026-10-05'))).toEqual({
    period: expect.objectContaining({ start: '2026-10-05T00:00:00+08:00' }), capture: 'not-captured' })
  expect(report.evalReport.blockers.filter(item => item.kind !== 'source')).toEqual([])
  expect(report.markdown).not.toContain('Pending reviews')
})

test('T11-05 G2 a fix recorded with cost-usd, turns, user-turns and tokens clears every usage blocker', async () => {
  const s = space()
  await s.record(meteredFix('Metered', 14))
  const { report } = await s.report(CUTOFF, { now: '2026-10-16T16:05:00+08:00' })
  expect(report.evalReport.evidence.completeness).toMatchObject({ fixTasks: 1, usage: 1 })
  expect(report.evalReport.blockers.filter(item => item.kind === 'usage-unavailable')).toEqual([])
  expect(report.markdown).not.toContain('Usage unavailable')
})

// G2-F2: Date.parse reads 24:00 as next-day midnight; 23:60 and 23:59:60 it refuses.
const UNREAL_TIMES = ['2026-10-18T24:00:00+08:00', '2026-10-18T23:60:00+08:00', '2026-10-18T23:59:60+08:00']
const LAST_SECOND = '2026-10-18T23:59:59+08:00'

test('T11-05 QA F1 an --as-of calendar date that does not exist is refused, not rolled into the next month', async () => {
  const s = space()
  for (const asOf of ['2027-02-30T00:00:00+08:00', '2027-02-29T12:00:00+08:00', '2026-11-31T00:00:00Z',
    '+002026-10-16T00:00:00Z', 'Fri Oct 16 2026 10:00:00 GMT+08:00', ...UNREAL_TIMES]) {
    expect(await s.report(asOf, { now: '2027-03-09T09:00:00+08:00' })).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
  for (const asOf of ['2028-02-29T00:00:00+08:00', LAST_SECOND]) {
    expect(await s.report(asOf, { now: '2028-03-01T09:00:00+08:00' })).toMatchObject({ exitCode: 0 })
  }
})

test('T11-05 N5 status --input asOf refuses a calendar date that does not exist', async () => {
  const s = space()
  const status = asOf => s.cli(['status', '--input', { asOf }, '--fixture-root', s.store])
  for (const asOf of ['2027-02-30T00:00:00+08:00', 'Fri Oct 16 2026 10:00:00 GMT+08:00', ...UNREAL_TIMES]) {
    expect(await status(asOf)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
  for (const asOf of ['2028-02-29T00:00:00+08:00', LAST_SECOND]) expect(await status(asOf)).toMatchObject({ exitCode: 0 })
})

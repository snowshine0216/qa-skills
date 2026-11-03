import { afterEach, expect, test } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { qualityFixture } from './fixtures/native.mjs'
import { projectCandidateRange } from '../../../lib/dashboard/quality/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
const at = '2026-10-26T16:00:00Z'
const candidateProof = date => ({ id: `candidate-proof-${date}`, envelope: {}, coverage: { schema: 'qa-progress-calendar-coverage/v1', diagnostics: [], claims: [{
  stream: 'feature-testing', populationKey: 'feature-testing-candidates', read: 'complete', historicalCoverage: 'complete',
  window: calendarRange(date, date), observedAt: '2026-10-30T00:00:00Z', knowledgeCutoff: '2026-10-30T00:00:00Z', gaps: [],
  proofRefs: [{ path: 'isolated-synthetic-exhaustive-proof.json', sha256: 'a'.repeat(64) }] }] } })
test('a false-alarm with a blank reason is invalid: out of the denominator, visible, and not a false', async () => {
  const f = qualityFixture(cleanup)
  await f.add(1, 'real', at)
  await f.add(2, 'false-alarm', at)
  const path = join(f.dir('run-a'), 'test-results.md') // the producer refuses a blank reason; a hand-edited table can still carry one
  writeFileSync(path, readFileSync(path, 'utf8').replace('env: synthetic', ''))
  await f.sync('blank-reason')
  expect(f.project().quality.span).toMatchObject({ k: 1, n: 1, false: 0, invalid: 1, awaiting: 0, display: '100.0%' })
})
test('enumerated 3 true / 1 false / 2 awaiting is 75.0% over n=4 with a Wilson interval', async () => {
  const f = qualityFixture(cleanup)
  for (const [i, verdict] of ['real', 'duplicate', 'real', 'false-alarm', '', 'needs-info'].entries()) await f.add(i + 1, verdict, at)
  await f.sync('enumerated')
  expect(f.project().quality.span).toMatchObject({ true: 3, false: 1, awaiting: 2, invalid: 0, k: 3, n: 4, display: '75.0%', interval: { display: '30.1–95.4%' }, unit: 'candidate decisions' })
})
test('a zero adjudicated denominator is unavailable', async () => {
  const f = qualityFixture(cleanup)
  await f.add(1, '', at); await f.add(2, 'needs-info', at)
  await f.sync('awaiting-only')
  expect(f.project().quality.span).toMatchObject({ n: 0, awaiting: 2, rate: null, display: 'Unavailable', interval: null })
})
test('a complete-empty candidate population is a qualified zero, not unknown', () => {
  const range = calendarRange('2026-10-27', '2026-10-27')
  const result = projectCandidateRange({ records: [], sources: [candidateProof('2026-10-27')], range })
  expect(result.days[0]).toMatchObject({ status: 'complete-empty', n: 0, display: 'Unavailable', rows: [] })
  expect(projectCandidateRange({ records: [], sources: [], range }).days[0].status).toBe('unknown')
})
test('a Run started 23:30 Shanghai counts on the day of firstRecordedAt 00:10 next day, never on the Run-start day', async () => {
  const f = qualityFixture(cleanup)
  await f.add(1, 'real', '2026-10-26T16:10:00Z', { start: '2026-10-26 23:30' })
  await f.sync('cross-midnight')
  const quality = f.project('2026-10-26', '2026-10-27').quality
  expect(quality.days.map(day => day.n)).toEqual([0, 1])
  expect(quality.days[1].rows[0].firstRecordedAt).toBe('2026-10-26T16:10:00Z')
})

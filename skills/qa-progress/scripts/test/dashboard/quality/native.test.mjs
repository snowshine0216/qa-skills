import { afterEach, expect, test } from 'vitest'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { writeCandidate } from '../../../../../qa-test-run/scripts/lib/candidates/write.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence, correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { nativeFixture, writeRun, request, settle } from '../feature-execution/fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
const at = '2026-10-27T02:00:00Z'
async function fixture() {
  const f = nativeFixture(); cleanup.push(f.dispose); writeRun(f.plansRoot, { start: '2026-10-26 00:00', candidates: [] })
  const runDir = join(f.plansRoot, 'BCIN-1/runs/run-a'); mkdirSync(join(runDir, 'findings/issues'), { recursive: true })
  writeFileSync(join(runDir, 'findings/issues/I-1.md'), '# I-1: synthetic\n- Kind: product (confirmed)\n- Seen: 3 of 3\n')
  await writeCandidate({ root: f.plansRoot, runDir, id: 'DC-1', finding: '[I-1](findings/issues/I-1.md)', changes: { verdict: 'false-alarm', reason: 'env: synthetic' } }, { clock: () => at })
  const executor = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: f.feature, clock: () => '2026-10-29T00:00:00Z' } }); cleanup.push(executor.close)
  return { ...f, runDir, executor }
}
const project = f => projectCalendar({ ...readCalendarEvidence({ dbPath: f.appDbPath }), range: calendarRange('2026-10-27', '2026-10-27') })
test('producer → native capture → fenced Sync keeps candidate and execution clocks and units separate', async () => {
  const f = await fixture(); f.executor.start(request()); const done = await settle(f.executor)
  expect(done.state).toBe('succeeded')
  expect(done.sources[0].receipt.units).toEqual({ executionRuns: 1, candidates: 1 })
  const calendar = project(f)
  expect(calendar.feature.span.runs.eligible).toBe(0)
  expect(calendar.quality.span).toMatchObject({ k: 0, n: 1, awaiting: 0, unit: 'candidate decisions' })
  expect(calendar.quality.span.rows[0]).toMatchObject({ firstRecordedAt: at, technicalAssessment: 'product (confirmed)' })
})
test.each(['Run', 'Summary'])('independent native candidate survives invalid %s without changing execution counts', async section => {
  const f = await fixture(), path = join(f.runDir, 'test-results.md')
  const text = readFileSync(path, 'utf8')
  writeFileSync(path, section === 'Run' ? text.replace(/^.*Run:.*$/m, 'Run: invalid') : text.replace('## Summary', '## Invalid summary'))
  f.executor.start(request()); expect((await settle(f.executor)).state).toBe('partial')
  const calendar = project(f)
  expect(calendar.quality.span.n).toBe(1)
  expect(calendar.feature.span.runs.eligible).toBe(0)
})
test('typed verdict/reason correction, replay, raw conflict, clear and immutable rejection use common store', async () => {
  const f = await fixture(); f.executor.start(request()); await settle(f.executor)
  const record = readCalendarEvidence({ dbPath: f.appDbPath }).records.find(row => row.kind === 'feature-candidate')
  const options = { dbPath: f.appDbPath, recordId: record.id, expectedRevision: record.revision, mutationId: 'quality-edit', reason: 'owner reviewed synthetic reproduction', value: { verdict: 'real', reason: 'owner' } }
  const corrected = correctRetainedRecord(options)
  expect(correctRetainedRecord(options)).toEqual(corrected)
  expect(project(f).quality.span.k).toBe(1)
  for (const value of ['ai-verify-pass', { verdict: 'real', reason: '', firstRecordedAt: at }]) {
    expect(() => correctRetainedRecord({ ...options, value, mutationId: JSON.stringify(value), expectedRevision: corrected.revision })).toThrow()
  }
  clearRetainedCorrection({ ...options, expectedRevision: corrected.revision, mutationId: 'clear-quality' })
  expect(project(f).quality.span.k).toBe(0)
})
test('reordered native producer row preserves identity, cohort, human value and quality through capture and Sync', async () => {
  const f = await fixture(), path = join(f.runDir, 'test-results.md')
  const reorder = text => text.split('\n').map(line => {
    if (!line.startsWith('|') || line.split('|').length !== 9) return line
    const cells = line.split('|').slice(1, -1)
    return '|' + [cells.at(-1), ...cells.slice(0, -1)].join('|') + '|'
  }).join('\n')
  writeFileSync(path, reorder(readFileSync(path, 'utf8')))
  await writeCandidate({ root: f.plansRoot, runDir: f.runDir, id: 'DC-1', finding: '[I-1](findings/issues/I-1.md)', changes: { verdict: 'real', reason: 'owner' } }, { clock: () => '2026-11-01T00:00:00Z' })
  const before = readFileSync(path, 'utf8')
  f.executor.start(request('reordered')); const done = await settle(f.executor)
  expect(done.state).toBe('succeeded')
  expect(done.sources[0].receipt.units).toEqual({ executionRuns: 1, candidates: 1 })
  const calendar = project(f)
  expect(calendar.feature.span.runs.eligible).toBe(0)
  expect(calendar.quality.span).toMatchObject({ k: 1, n: 1, awaiting: 0 })
  expect(calendar.quality.span.rows[0]).toMatchObject({ firstRecordedAt: at, technicalAssessment: 'product (confirmed)', value: { verdict: 'real', reason: 'owner' } })
  expect(readFileSync(path, 'utf8')).toBe(before)
})

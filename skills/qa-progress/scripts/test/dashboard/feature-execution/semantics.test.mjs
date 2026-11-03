import { afterEach, expect, test } from 'vitest'
import { mkdirSync, writeFileSync, readFileSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { clearRetainedCorrection, correctRetainedRecord, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { nativeFixture, writeRun, request, settle } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
function setup() {
  const fixture = nativeFixture(); cleanup.push(fixture.dispose)
  const executor = createSyncExecutor({ ...fixture, sync: { rtt: null, github: null, rca: null, feature: fixture.feature,
    clock: () => '2026-10-30T01:00:00Z' } }); cleanup.push(executor.close)
  const view = () => projectCalendar({ ...readCalendarEvidence({ dbPath: fixture.appDbPath }), range: calendarRange('2026-10-27', '2026-10-29') }).feature
  return { ...fixture, executor, view }
}
test('original and cross-day equivalent reclassification count once; selected rerun keeps its own parent and dossiers add no TCs', async () => {
  const f = setup()
  writeRun(f.plansRoot, { name: 'original', start: '2026-10-27 23:55' })
  const reclassified = writeRun(f.plansRoot, { name: 'view', start: '2026-10-28 01:00' })
  writeFileSync(join(dirname(reclassified), 'RECLASSIFICATION.md'), '**Original Run:** `original`\n')
  const rerun = writeRun(f.plansRoot, { name: 'selected', start: '2026-10-29 01:00', state: '**paused**: environment' })
  writeFileSync(join(dirname(rerun), 'run-context.json'), JSON.stringify({ parentCampaignRun: 'original', selectedCases: ['TC-01'] }))
  mkdirSync(join(dirname(reclassified), 'audit'))
  writeFileSync(join(dirname(reclassified), 'audit/I-01.md'), 'A retest dossier, not an execution.')
  f.executor.start(request()); expect((await settle(f.executor)).state).toBe('succeeded')
  const view = f.view()
  expect(view.days.map(day => day.runs.eligible)).toEqual([1, 0, 1])
  expect(view.span.recorded.handled).toBe(24)
  expect(view.days[0].executions[0].views).toHaveLength(2)
  expect(view.days[0].executions[0].retestDossiers).toHaveLength(1)
  expect(view.days[2].executions[0].parentExecutionId).toBe('BCIN-1/original')
})
test('malformed neighbor withholds its components; all-pass running stays running and finished notRun remains finished', async () => {
  const f = setup()
  const good = writeRun(f.plansRoot, { name: 'finished', start: '2026-10-27 12:00' })
  const running = writeRun(f.plansRoot, { name: 'running', start: '2026-10-27 13:00', state: '**running** (TC-13)' })
  writeFileSync(running, readFileSync(running, 'utf8').replace('| **All** | 9 | 2 | 1 | 1 | 13 |', '| **All** | 13 | 0 | 0 | 0 | 13 |'))
  writeRun(f.plansRoot, { name: 'broken', text: readFileSync(good, 'utf8').replace('| **All** | 9 | 2 | 1 | 1 | 13 |', '| **All** | 9 | 2 | 1 | 1 | 99 |') })
  f.executor.start(request()); expect((await settle(f.executor)).state).toBe('partial')
  expect(f.view().span.runs).toEqual({ eligible: 2, finished: 1, running: 1, paused: 0 })
  expect(f.view().span.recorded.handled).toBe(25)
  expect(f.view().span.finished.notRun).toBe(1)
  expect(f.view().span.completeTotal).toBeNull()
  expect(f.view().span.exclusions.length).toBeGreaterThan(0)
})
test('empty native traversal is unknown, and Feature correction and Clear are both rejected at the store boundary', async () => {
  const f = setup(); f.executor.start(request()); await settle(f.executor)
  expect(f.view().span.recorded).toBeNull()
  writeRun(f.plansRoot, { start: '2026-10-27 12:00' }); f.executor.start(request('populated')); await settle(f.executor)
  const record = readCalendarEvidence({ dbPath: f.appDbPath }).records.find(record => record.kind === 'feature-execution')
  const mutation = { dbPath: f.appDbPath, recordId: record.id, expectedRevision: record.revision, reason: 'read-only check', mutationId: 'rejected', value: 'ai-verify-pass' }
  expect(() => correctRetainedRecord(mutation)).toThrow('UNSUPPORTED_VALUE')
  expect(() => clearRetainedCorrection({ ...mutation, mutationId: 'rejected-clear' })).toThrow('UNSUPPORTED_VALUE')
})
test('failed read preserves old progress and reports independent current read failure with original age', async () => {
  const f = setup(); writeRun(f.plansRoot, { start: '2026-10-27 12:00' })
  f.executor.start(request()); await settle(f.executor)
  renameSync(f.plansRoot, `${f.plansRoot}-unavailable`)
  f.executor.start(request('failed-read')); expect((await settle(f.executor)).state).toBe('failed')
  const view = f.view()
  expect(view.span.recorded.handled).toBe(12)
  expect(view.sourceRead.state).toBe('failed')
  expect(view.span.executions[0].views[0].observedAt).toBe('2026-10-30T01:00:00Z')
})

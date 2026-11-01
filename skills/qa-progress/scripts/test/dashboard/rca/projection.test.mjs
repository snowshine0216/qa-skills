import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { fixture } from './fixtures/candidates.mjs'
import { retainSyntheticStages, syntheticStageSource } from './fixtures/stages.mjs'
import { openRecordStore } from '../../../lib/dashboard/record-schema.mjs'
import { retainApplicationSource } from '../../../lib/dashboard/record-store.mjs'
import { calendarHttpResponse } from '../../../lib/dashboard/calendar/http.mjs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
it('isolated labelled native-stage fixture survives durable read and projects all days with exact stage zeros', () => {
  const f = fixture(); roots.push(f.root); retainSyntheticStages(f)
  const view = projectCalendar({ ...readCalendarEvidence({ dbPath: f.appDbPath }), range: calendarRange('2026-10-25','2026-10-27') })
  expect(view.rca.stages.designation).toContain('Synthetic')
  expect(view.rca.stages.populations).toEqual({ 'candidate-approved': 1, 'draft-approved': 1, posted: 1, 'knowledge-collected': 1 })
  expect(view.days.map(day => day.rca.populations.posted)).toEqual([1,0,0])
  expect(view.rca.stages.events[2].summary).toContain('Synthetic')
})
it('public candidate-free production projection retains unavailable stages and candidate completeness cannot prove stage zero', () => {
  const view = projectCalendar({ records: [], sources: [], range: calendarRange('2026-10-25','2026-10-27') })
  expect(view.rca.stages.status).toBe('unavailable')
  expect(Object.values(view.rca.stages.populations)).toEqual([null,null,null,null])
  expect(view.days.map(day => day.rca.status)).toEqual(['unavailable','unavailable','unavailable'])
})
it.each(['early', 'partial', 'gaps', 'daily'])('retains original %s claims through durable HTTP and fresh-process reopen without writes', mode => {
  const f = fixture(); roots.push(f.root)
  const raw = syntheticStageSource(f.root), original = raw.rcaStageEvidence.coverage
  const dates = ['2026-10-25', '2026-10-26', '2026-10-27']
  const claims = mode === 'early' ? original.map(c => ({ ...c, observedAt: c.window.start, knowledgeCutoff: c.window.start })) :
    mode === 'partial' ? [...original, ...original.map(c => ({ ...c, read: 'partial', observedAt: '2026-11-03T01:00:00Z' }))] :
      mode === 'gaps' ? original.map(c => ({ ...c, gaps: [{ code: 'history-truncated' }] })) :
        original.flatMap(c => dates.map(date => ({ ...c, window: calendarRange(date, date) })))
  const dbPath = join(f.root, 'coverage.sqlite'), db = openRecordStore(dbPath)
  try { db.exec('BEGIN IMMEDIATE'); retainApplicationSource(db, { ...raw,
    rcaStageEvidence: { ...raw.rcaStageEvidence, coverage: claims } }); db.exec('COMMIT') }
  finally { db.close() }
  const before = readCalendarEvidence({ dbPath }), url = new URL('http://localhost/api/calendar?start=2026-10-25&end=2026-10-27')
  const response = calendarHttpResponse({ method: 'GET' }, url, { appDbPath: dbPath, calendarClock: () => '2026-11-04T01:00:00Z' })
  expect(response.status).toBe(200)
  expect(Object.values(response.body.rca.stages.populations)).toEqual(mode === 'daily' ? [1, 1, 1, 1] : [null, null, null, null])
  expect(response.body.rca.stages.metrics.posted.retainedCount).toBe(1)
  expect(before.sources[0].envelope.rcaStageEvidence.coverage).toEqual(claims)
  expect(readCalendarEvidence({ dbPath })).toEqual(before)
  const module = new URL('../../../lib/dashboard/calendar/http.mjs', import.meta.url).href
  const code = `const {calendarHttpResponse}=await import(${JSON.stringify(module)});console.log(JSON.stringify(calendarHttpResponse({method:'GET'},new URL(${JSON.stringify(url.href)}),{appDbPath:${JSON.stringify(dbPath)},calendarClock:()=> '2026-11-04T01:00:00Z'})))`
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(child.error).toBeUndefined()
  expect(child.status, child.stderr).toBe(0)
  expect(JSON.parse(child.stdout)).toEqual(response)
})
it.each(['early', 'partial', 'daily'])('installs explicitly labelled synthetic %s browser coverage without production stage authority', mode => {
  const f = fixture(); roots.push(f.root); retainSyntheticStages(f, mode)
  const view = projectCalendar({ ...readCalendarEvidence({ dbPath: f.appDbPath }), range: calendarRange('2026-10-25', '2026-10-27') })
  expect(view.rca.stages.designation).toContain('Synthetic')
  expect(view.days.map(day => day.rca.populations.posted)).toEqual(mode === 'early' ? [null, null, null] : mode === 'partial' ? [1, null, 0] : [1, 0, 0])
  if (mode === 'daily') expect(view.rca.stages.metrics.posted.coverage.days.map(day => day.proof[0].window.start))
    .toEqual(['2026-10-24T16:00:00.000Z', '2026-10-25T16:00:00.000Z', '2026-10-26T16:00:00.000Z'])
})

it.each(['unorderable', 'mixed', 'identity'])('retains explicitly synthetic %s native alternatives across durable fresh-process calendar reads', mode => {
  const f = fixture(); roots.push(f.root)
  const original = retainSyntheticStages(f, mode)
  const url = new URL('http://localhost/api/calendar?start=2026-10-25&end=2026-10-27')
  const response = calendarHttpResponse({ method: 'GET' }, url, { appDbPath: f.appDbPath })
  const expected = { 'candidate-approved': 0, 'draft-approved': null, posted: null, 'knowledge-collected': 0 }
  expect(response.status).toBe(200)
  expect(response.body.rca.stages.populations).toEqual(expected)
  expect(response.body.rca.stages.events).toEqual([])
  expect(response.body.rca.stages.excluded[0].alternatives).toHaveLength(2)
  expect(response.body.rca.stages.excluded[0].copies).toEqual(expect.arrayContaining(original.rcaStageEvidence.events))
  for (const event of original.rcaStageEvidence.events) expect(response.body.rca.stages.excluded[0].alternatives)
    .toContainEqual({ ...event, qualification: mode === 'mixed' && event.stage === 'posted' ? 'ELIGIBLE' : 'NATIVE_EVENT_IDENTITY_MISSING' })
  expect(response.body.days.map(day => day.rca.populations.posted)).toEqual(mode === 'mixed' ? [null, 0, 0] : [null, null, null])
  expect(response.body.days.map(day => day.rca.populations['draft-approved'])).toEqual([null, null, null])
  const module = new URL('../../../lib/dashboard/calendar/http.mjs', import.meta.url).href
  const code = `const {calendarHttpResponse}=await import(${JSON.stringify(module)});console.log(JSON.stringify(calendarHttpResponse({method:'GET'},new URL(${JSON.stringify(url.href)}),{appDbPath:${JSON.stringify(f.appDbPath)}})))`
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(child.error).toBeUndefined()
  expect(child.status, child.stderr).toBe(0)
  expect(JSON.parse(child.stdout)).toEqual(response)
  expect(readCalendarEvidence({ dbPath: f.appDbPath }).sources[0].envelope.rcaStageEvidence).toEqual(original.rcaStageEvidence)
})

import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { fixture } from './fixtures/candidates.mjs'
import { retainSyntheticStages } from './fixtures/stages.mjs'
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

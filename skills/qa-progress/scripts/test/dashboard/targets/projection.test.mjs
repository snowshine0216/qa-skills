import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { targetSegments } from '../../../lib/dashboard/targets/projection.mjs'
import { listTargets, saveTarget } from '../../../lib/dashboard/targets/store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { targetMetricCatalog } from '../../../lib/dashboard/calendar/declared-metrics.mjs'

const metricId = 'rtt-outcomes', unit = targetMetricCatalog[metricId]
const span = { startDate: '2026-10-14', endDate: '2026-10-22' }
const row = (effectiveDate, value, extra = {}) => ({ metricId, unit, effectiveDate, value, ...extra })
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

it('splits an Oct 14-22 span at both revisions with no averaged or whole-span verdict', () => {
  const result = targetSegments(span, [row('2026-10-15', 0.5), row('2026-10-20', 0.8)])
  expect(result).toEqual([
    { start: '2026-10-14', end: '2026-10-15', target: null },
    { start: '2026-10-15', end: '2026-10-20', target: 0.5, unit },
    { start: '2026-10-20', end: '2026-10-23', target: 0.8, unit },
  ])
  expect(result.some(segment => segment.start === span.startDate && segment.end === '2026-10-23')).toBe(false)
})

it('keeps a span before the first target unset and preserves zero as a value', () => {
  expect(targetSegments(span, [row('2026-10-25', 0.5)])).toEqual([
    { start: '2026-10-14', end: '2026-10-23', target: null },
  ])
  const zero = targetSegments({ startDate: '2026-10-14', endDate: '2026-10-15' }, [row('2026-10-14', 0)])
  expect(zero).toEqual([{ start: '2026-10-14', end: '2026-10-16', target: 0, unit }])
  expect(zero[0].target).not.toBe(null)
})

it('applies only the latest committed revision of a same-date edit', () => {
  const dbPath = join(realpathSync(mkdtempSync(join(tmpdir(), 'avm-target-projection-'))), 'metrics.sqlite')
  roots.push(join(dbPath, '..'))
  const base = { dbPath, metricId, unit, effectiveDate: '2026-10-15', reason: 'Edit' }
  saveTarget({ ...base, value: 0.4, expectedRevision: 0, mutationId: 'rev-1' })
  saveTarget({ ...base, value: 0.9, expectedRevision: 1, mutationId: 'rev-2' })
  expect(targetSegments(span, listTargets({ dbPath }))).toEqual([
    { start: '2026-10-14', end: '2026-10-15', target: null },
    { start: '2026-10-15', end: '2026-10-23', target: 0.9, unit },
  ])
})

it('groups calendar target segments by metric so a later date cannot overlap another unit group', () => {
  const targets = [row('2026-10-15', 0.5, { unit: 'qualifying issues' }), row('2026-10-20', 0.8),
    { metricId: 'script-outcomes', unit: targetMetricCatalog['script-outcomes'], effectiveDate: '2026-10-16', value: 3 }]
  const groups = projectCalendar({ records: [], sources: [], targets, range: calendarRange(span.startDate, span.endDate) }).targets
  const rtt = groups.filter(group => group.metricId === metricId)
  expect(rtt.map(({ start, end, target }) => [start, end, target])).toEqual([
    ['2026-10-14', '2026-10-15', null], ['2026-10-15', '2026-10-20', 0.5], ['2026-10-20', '2026-10-23', 0.8],
  ])
  expect(rtt[1].unit).toBe('qualifying issues')
  expect(rtt[2].unit).toBe(unit)
  expect(groups.filter(group => group.metricId === 'script-outcomes').map(group => group.target)).toEqual([null, 3])
})

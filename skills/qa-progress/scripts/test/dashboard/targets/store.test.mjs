import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openRecordStore } from '../../../lib/dashboard/record-schema.mjs'
import { listTargets, readTarget, saveTarget } from '../../../lib/dashboard/targets/store.mjs'
import { targetMetricCatalog } from '../../../lib/dashboard/calendar/declared-metrics.mjs'

const metricId = 'rtt-outcomes', unit = targetMetricCatalog[metricId]

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-targets-')))
  roots.push(root)
  return { dbPath: join(root, 'metrics.sqlite') }
}

it('keeps before-first targets unset, treats zero as a value, and selects the latest effective date', () => {
  const f = fixture()
  expect(readTarget({ ...f, metricId, effectiveDate: '2026-10-14' })).toBe(null)
  saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 0, expectedRevision: 0, mutationId: 't-1', reason: 'Baseline target' })
  saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-20', value: 0.9, expectedRevision: 0, mutationId: 't-2', reason: 'Quarterly target' })
  expect(readTarget({ ...f, metricId, effectiveDate: '2026-10-14' })).toBe(null)
  expect(readTarget({ ...f, metricId, effectiveDate: '2026-10-15' })).toMatchObject({ value: 0, effectiveDate: '2026-10-15' })
  expect(readTarget({ ...f, metricId, effectiveDate: '2026-10-25' })).toMatchObject({ value: 0.9, effectiveDate: '2026-10-20' })
})

it('replays a mutation, retains same-date history, and rejects stale revisions', () => {
  const f = fixture()
  const first = saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 0.5, expectedRevision: 0, mutationId: 'same-date-1', reason: 'Initial' })
  expect(saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 0.5, expectedRevision: 0, mutationId: 'same-date-1', reason: 'Initial' })).toEqual(first)
  const revised = saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 0.7, expectedRevision: 1, mutationId: 'same-date-2', reason: 'Owner revised' })
  expect(revised).toMatchObject({ revision: 2, value: 0.7 })
  expect(revised.history).toHaveLength(2)
  expect(() => saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 0.8, expectedRevision: 1, mutationId: 'stale', reason: 'Stale tab' })).toThrowError(expect.objectContaining({ code: 'STALE_REVISION' }))
  expect(listTargets(f)).toHaveLength(1)
})

it('rolls back an injected failure without losing the prior committed target', () => {
  const f = fixture()
  saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 0.5, expectedRevision: 0, mutationId: 'baseline', reason: 'Initial' })
  expect(() => saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 0.8, expectedRevision: 1, mutationId: 'failed', reason: 'Retry', fault: point => { if (point === 'before-commit') throw new Error('INJECTED') } })).toThrow('INJECTED')
  expect(readTarget({ ...f, metricId, effectiveDate: '2026-10-15' })).toMatchObject({ revision: 1, value: 0.5 })
})

it('rejects impossible dates and conflicting mutation replays', () => {
  const f = fixture()
  expect(() => saveTarget({ ...f, metricId, unit, effectiveDate: '2026-02-30', value: 0.5,
    expectedRevision: 0, mutationId: 'bad-date', reason: 'Invalid date' })).toThrowError(expect.objectContaining({ code: 'INVALID_EFFECTIVE_DATE' }))
  saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 0.5,
    expectedRevision: 0, mutationId: 'replay', reason: 'Initial' })
  expect(() => saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 0.7,
    expectedRevision: 0, mutationId: 'replay', reason: 'Changed replay' })).toThrowError(expect.objectContaining({ code: 'MUTATION_ID_CONFLICT' }))
})

it.each([
  ['an unknown metric', { metricId: 'bananas-metric', unit }, 'TARGET_METRIC_UNKNOWN'],
  ['a unit that is not the declared one', { metricId, unit: 'bananas' }, 'TARGET_UNIT_MISMATCH'],
  ['an inherited property name as metric', { metricId: 'constructor', unit }, 'TARGET_METRIC_UNKNOWN'],
])('rejects %s without writing', (_label, override, code) => {
  const f = fixture()
  expect(() => saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 1, expectedRevision: 0,
    mutationId: 'undeclared', reason: 'Invalid', ...override })).toThrowError(expect.objectContaining({ code }))
  expect(listTargets(f)).toEqual([])
})

it('keeps a legacy row with an undeclared unit readable', () => {
  const f = fixture()
  saveTarget({ ...f, metricId, unit, effectiveDate: '2026-10-15', value: 1, expectedRevision: 0, mutationId: 'seed', reason: 'Seed' })
  const db = openRecordStore(f.dbPath)
  db.prepare("UPDATE metric_targets SET unit = 'qualifying issues'").run()
  db.close()
  expect(readTarget({ ...f, metricId, effectiveDate: '2026-10-16' })).toMatchObject({ unit: 'qualifying issues', value: 1 })
  expect(listTargets(f)).toHaveLength(1)
})

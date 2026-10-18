import { afterEach, expect, test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
function space() {
  const base = workspace(); spaces.push(base)
  const write = value => { const path = join(base.root, `g-${Date.now()}-${Math.random()}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const select = request => runQaProgressCli(['select-goals', '--input', write(request), '--fixture-root', base.store])
  return { ...base, select }
}

const six = ['customer', 'feature', 'ai', 'learning', 'release', 'collaboration'].map(id => ({ id, name: id }))
const four = six.slice(0, 4)

test('AC57 expired Q4 with no replacement keeps metrics continuous and awaits goal configuration', async () => {
  const s = space()
  await s.select({ now: '2026-10-01T00:00:00+08:00', actor: 'goals', configs: [
    { configId: 'q4', revision: '1', state: 'approved', effectiveFrom: '2026-10-01T00:00:00+08:00',
      effectiveTo: '2027-01-01T00:00:00+08:00', goals: six.map(goal => ({ ...goal })) }] })
  const result = await s.select({ now: '2027-01-02T00:00:00+08:00', actor: 'goals', asOf: '2027-01-02T00:00:00+08:00',
    metrics: [{ id: 'track-a-v', explicitRetirement: false }] })
  expect(result.selected).toMatchObject({ state: 'awaiting-configuration', metricsContinue: true })
  expect(result.metrics[0]).toMatchObject({ retainedDespiteGoalExpiry: true, retired: false })
})

test('AC58/AC59 four-goal config activates by date; six-goal history reproduced; metrics not silently retired', async () => {
  const s = space()
  await s.select({ now: '2026-12-01T00:00:00+08:00', actor: 'goals', configs: [
    { configId: 'q4', revision: '1', state: 'approved', effectiveFrom: '2026-10-01T00:00:00+08:00',
      effectiveTo: '2027-01-01T00:00:00+08:00', goals: six.map(goal => ({ ...goal })) },
    { configId: '2027-h1', revision: '1', state: 'approved', effectiveFrom: '2027-01-01T00:00:00+08:00',
      effectiveTo: null, goals: four.map(goal => ({ ...goal })) }] })
  const active = await s.select({ now: '2027-01-01T00:00:00+08:00', actor: 'goals', asOf: '2027-01-01T00:00:00+08:00',
    reproduceHistory: true, metrics: [{ id: 'm1', explicitRetirement: false }] })
  expect(active.selected).toMatchObject({ state: 'active', configId: '2027-h1' })
  expect(active.selected.goals).toHaveLength(4)
  expect(active.historical).toEqual({ rows: 6, reproduced: true, evidenceCopied: false })
  expect(active.metrics[0].retired).toBe(false)
})

test('AC60/AC61 midmonth segments without proration; Dec31 start stays in December cohort', async () => {
  const s = space()
  await s.select({ now: '2026-11-01T00:00:00+08:00', actor: 'goals', configs: [
    { configId: 'q4', revision: '1', state: 'approved', effectiveFrom: '2026-10-01T00:00:00+08:00', effectiveTo: null, goals: six }] })
  const result = await s.select({ now: '2026-11-20T00:00:00+08:00', actor: 'goals', asOf: '2026-11-20T00:00:00+08:00',
    monthStart: '2026-11-01T00:00:00+08:00', monthEnd: '2026-12-01T00:00:00+08:00',
    midmonthChanges: [{ at: '2026-11-15T00:00:00+08:00', version: 'v2', target: 't2' }],
    crossQuarter: { startedAt: '2026-12-31T10:00:00+08:00', verifiedAt: '2027-01-02T10:00:00+08:00' } })
  expect(result.segments[0]).toMatchObject({ version: 'v2', blended: false })
  expect(result.crossQuarter).toMatchObject({ startCohort: '2026-12', activityMonth: '2027-01', automaticCurrentGoalAchievement: false })
})

test('AC62/AC63 overlap blocks only affected goals; unsupported future measure stays unavailable without source expansion', async () => {
  const s = space()
  const saved = await s.select({ now: '2026-10-01T00:00:00+08:00', actor: 'goals', configs: [
    { configId: 'a', revision: '1', state: 'approved', effectiveFrom: '2026-10-01T00:00:00+08:00',
      effectiveTo: '2026-12-01T00:00:00+08:00', goals: [{ id: 'customer', name: 'c' }, { id: 'feature', name: 'f' }] },
    { configId: 'b', revision: '1', state: 'approved', effectiveFrom: '2026-11-01T00:00:00+08:00',
      effectiveTo: '2027-01-01T00:00:00+08:00', goals: [{ id: 'customer', name: 'c' }, { id: 'ai', name: 'a' }] }] })
  expect(saved.validation.blocked.some(item => item.goalIds.includes('customer'))).toBe(true)
  const result = await s.select({ now: '2026-11-15T00:00:00+08:00', actor: 'goals', asOf: '2026-11-15T00:00:00+08:00',
    futureGoals: [{ id: 'brand-new', measure: 'unsupported' }], correction: { error: 'old-typo' } })
  expect(result.unsupported[0]).toMatchObject({ state: 'unavailable', sourceExpansion: false })
  expect(result.restatement).toMatchObject({ label: 'restatement', rewrite: false })
})

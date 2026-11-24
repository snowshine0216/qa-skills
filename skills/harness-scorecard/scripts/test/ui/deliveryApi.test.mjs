// The Feature delivery API (SPEC-feature-delivery §6, plan T2): /api/delivery?release=<r> and the
// units behind its tiles (/api/rows). Pure: apiResponse over a loaded ledger.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { LEAD_6386, RECEIPTS, ROWS } from '../metrics/delivery/deliveryFixtures.mjs'

const AS_OF = '2026-11-24'
const ledger = { rows: ROWS, receipts: RECEIPTS, deliveryReleases: ['26.12', '27.1'] }
const get = (path, query = '', l = ledger) => apiResponse(path, new URLSearchParams(query), l, AS_OF)
const IDS = ['delivery.lead-time', 'delivery.stage-time.dev', 'delivery.stage-time.wait', 'delivery.stage-time.validation', 'delivery.loop-backs', 'rework.count', 'rework.time', 'rework.by-fixer', 'moss.wasted', 'moss.close-reason', 'regression.during-test', 'regression.after-delivery', 'customer.by-feature', 'attribution.checked']

describe('/api/delivery', () => {
  it('?release=26.12: the tracked releases newest first, the five results and one table row per feature', () => {
    const { status, body } = get('/api/delivery', 'release=26.12')
    expect(status).toBe(200)
    expect(body.release).toBe('26.12')
    expect(body.releases).toEqual(['27.1', '26.12'])
    expect(body.metrics.map((m) => m.metricId)).toEqual(IDS)
    expect(body.metrics.every((m) => m.release === '26.12')).toBe(true)
    expect(body.metrics[0]).toMatchObject({ median: 7, n: 4, pending: 2 })
    expect(body.features.map((f) => f.key)).toEqual(['BCIN-6386', 'BCIN-7001', 'BCIN-7002', 'BCIN-7003', 'BCIN-7004', 'BCIN-7005', 'BCIN-7006', 'BCIN-7007', 'BCIN-7008'])
  })

  it('a feature row: key, kind, status, the two dates, lead and stage days, loop-backs, AI tested and the reasons', () => {
    const row = get('/api/delivery', 'release=26.12').body.features.find((f) => f.key === 'BCIN-6386')
    expect(row).toMatchObject({
      key: 'BCIN-6386', summary: 'Feature BCIN-6386', kind: 'er-story', status: 'Done', project: 'BCIN', aiTested: true,
      inProgress: '2026-11-13', done: '2026-11-24', dev: 4, wait: 1.5, loopBacks: 1,
    })
    expect(row.lead).toBeCloseTo(LEAD_6386, 9)
    expect(row.why.lead).toBe('In Progress 2026-11-13 → Done 2026-11-24: 10.8 days')
    const unreadable = get('/api/delivery', 'release=26.12').body.features.find((f) => f.key === 'BCIN-7007')
    expect(unreadable).toMatchObject({ lead: null, dev: null, loopBacks: null, inProgress: null })
    expect(unreadable.why.lead).toBe('transitions unreadable (CHANGELOG_UNREADABLE)')
  })

  it('without ?release it shows the newest tracked release (version order)', () => {
    const { body } = get('/api/delivery')
    expect(body.release).toBe('27.1')
    expect(body.features.map((f) => f.key)).toEqual(['BCIN-7009'])
    expect(get('/api/delivery', '', { ...ledger, deliveryReleases: ['26.9', '26.12'] }).body.release).toBe('26.12')
  })

  it('a malformed release is 400 and an untracked one 404 (nothing computed)', () => {
    expect(get('/api/delivery', 'release=26.12%20OR%201%3D1')).toMatchObject({ status: 400, body: { error: 'INVALID_RELEASE' } })
    expect(get('/api/delivery', 'release=27.2')).toMatchObject({ status: 404, body: { error: 'UNTRACKED_RELEASE', release: '27.2', releases: ['27.1', '26.12'] } })
  })

  it('no tracked release: 200 with release null and empty lists', () => {
    expect(get('/api/delivery', '', { ...ledger, deliveryReleases: [] }).body).toMatchObject({ release: null, releases: [], features: [] })
  })

  it('filters by kind, AI tested and project; the time span does not apply', () => {
    const story = get('/api/delivery', 'release=26.12&kind=er-story').body
    expect(story.features.map((f) => f.key)).toEqual(['BCIN-6386'])
    expect(story.metrics[0].n).toBe(1)
    expect(get('/api/delivery', 'release=26.12&ai=yes').body.features.map((f) => f.key)).toEqual(['BCIN-6386', 'BCIN-7001'])
    expect(get('/api/delivery', 'release=26.12&project=OTHER').body.features).toEqual([])
    expect(get('/api/delivery', 'release=26.12&from=2030-01-01&to=2030-01-31').body.metrics[0].n).toBe(4)
    expect(get('/api/delivery', 'release=26.12&kind=epic')).toMatchObject({ status: 400, body: { error: 'INVALID_FILTER' } })
    expect(get('/api/delivery', 'release=26.12&ai=maybe')).toMatchObject({ status: 400, body: { error: 'INVALID_FILTER' } })
  })
})

describe('/api/delivery: defects per feature (T3)', () => {
  const features = get('/api/delivery', 'release=26.12').body.features
  const line = (key) => features.find((f) => f.key === key)

  it('each feature line carries its joined defects, its rework (Done) and R1 as k / n, and no per-defect list', () => {
    expect(line('BCIN-6386')).toMatchObject({ defects: 14, rework: 6, r1: { k: 0, n: 14 } })
    expect(line('BCIN-7001')).toMatchObject({ defects: 1, rework: 0, r1: { k: 1, n: 1 } })
    expect(line('BCIN-7002')).toMatchObject({ defects: 0, rework: 0, r1: { k: 0, n: 0 } })
    // T4's fixers is the per-class split (at most 5 counts), never a list of defects.
    expect(features.some((f) => Object.entries(f).some(([k, v]) => k !== 'fixers' && Array.isArray(v)))).toBe(false)
    expect(features.every((f) => f.fixers.length <= 5 && f.fixers.every((c) => Object.keys(c).join() === 'code,label,count'))).toBe(true)
  })

  it('the rework and R1 tiles: rework 6 Done + 1 unresolved, R1 1 / 15', () => {
    const metrics = get('/api/delivery', 'release=26.12').body.metrics
    expect(metrics.find((m) => m.metricId === 'rework.count')).toMatchObject({ state: 'ok', count: 6, pending: 1, byFeature: { 'BCIN-6386': 6, 'BCIN-7001': 0 } })
    expect(metrics.find((m) => m.metricId === 'regression.during-test')).toMatchObject({ state: 'ok', k: 1, n: 15 })
  })

  it('one feature\'s defects: /api/rows?metric=rework.count&feature=<KEY> lists them with status, resolution, regression and the reason', () => {
    const { status, body } = get('/api/rows', 'metric=rework.count&release=26.12&feature=BCIN-6386')
    expect(status).toBe(200)
    expect([body.hits.length, body.misses.length, body.pending.length, body.leftOut.length]).toEqual([6, 0, 0, 8])
    expect(body.labels).toMatchObject({ hits: 'Rework (resolved Done)', pending: 'Unresolved' })
    expect(body.hits[0]).toMatchObject({ key: 'BCIN-10864', title: 'Defect BCIN-10864', feature: 'BCIN-6386', run: 'Done · Done · Regression: Found by new feature testing', reason: { text: 'BCIN-10864 Done 2026-11-21 · linked' } })
    expect(body.leftOut[0]).toMatchObject({ run: 'Closed · Will Not Fix · Regression: Found by new feature testing', reason: { text: 'resolved Will Not Fix: not rework' } })
    expect(get('/api/rows', 'metric=regression.during-test&release=26.12').body.labels).toMatchObject({ hits: 'Regression = Yes', misses: 'Regression set, not Yes' })
  })
})

describe('/api/rows for a delivery metric (the units panel of a tile)', () => {
  it('lists measured, pending and left out of the chosen release, whatever the time span, with the panel labels', () => {
    const { status, body } = get('/api/rows', 'metric=delivery.lead-time&release=26.12&from=2030-01-01')
    expect(status).toBe(200)
    expect([body.hits.length, body.misses.length, body.pending.length, body.leftOut.length]).toEqual([4, 0, 2, 3])
    expect(body.labels).toMatchObject({ hits: 'Measured' })
    const unit = body.hits.find((u) => u.key === 'BCIN-6386')
    expect(unit).toMatchObject({ title: 'Feature BCIN-6386', reason: { text: 'In Progress 2026-11-13 → Done 2026-11-24: 10.8 days' } })
  })

  it('defaults to the newest tracked release and refuses a malformed one', () => {
    expect(get('/api/rows', 'metric=delivery.loop-backs').body.hits).toEqual([])
    expect(get('/api/rows', 'metric=delivery.loop-backs').body.misses.map((u) => u.key)).toEqual(['BCIN-7009'])
    expect(get('/api/rows', 'metric=delivery.loop-backs&release=x')).toMatchObject({ status: 400, body: { error: 'INVALID_RELEASE' } })
    expect(get('/api/rows', 'metric=delivery.loop-backs&release=26.12').body.labels).toEqual({ hits: 'Looped back', misses: 'No loop-back' })
  })
})

describe('/api/functions → feature-delivery', () => {
  const fn = get('/api/functions').body.functions.find((f) => f.id === 'feature-delivery')

  it('is the last function: no skills, so no cost, time, model or sessions; its metrics are for the newest tracked release', () => {
    expect(get('/api/functions').body.functions.map((f) => f.id).at(-1)).toBe('feature-delivery')
    expect(fn).toMatchObject({ name: 'Feature delivery', skills: [], totals: null, turnaround: [], sessions: null, counts: [] })
    expect(fn.metrics.map((m) => m.metricId)).toEqual(IDS)
    expect(fn.metrics[0].release).toBe('27.1')
  })
})

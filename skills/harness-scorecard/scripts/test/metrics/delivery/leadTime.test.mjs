// delivery.lead-time and delivery.stage-time.* (SPEC-feature-delivery §5) over delivery-feature rows of
// one release. Hand-computed expectations from deliveryFixtures.mjs. Pure.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../../lib/metrics/compute.mjs'
import { LEAD_6386, RECEIPTS, ROWS, receipt } from './deliveryFixtures.mjs'

const run = (id, options = {}) => computeOne(id, ROWS, { receipts: RECEIPTS, release: '26.12', includeUnits: true, ...options })
const keys = (units) => units.map((u) => u.row.facts.key).sort()

describe('delivery.lead-time (26.12)', () => {
  const r = run('delivery.lead-time')

  it('median and p75 of the four measured features (2, 4, 10, 10.816 days)', () => {
    expect(r).toMatchObject({ metricId: 'delivery.lead-time', kind: 'duration', state: 'ok', unit: 'd', n: 4, pending: 2, release: '26.12', tooFew: true, k: null, ci: null })
    expect(r.median).toBe(7)
    expect(r.value).toBe(7)
    expect(r.p75).toBeCloseTo(10 + 0.25 * (LEAD_6386 - 10), 9)
  })

  it('units: measured (hit), pending (hit null) and left out, each with its reason', () => {
    expect(keys(r.units.filter((u) => u.hit === true))).toEqual(['BCIN-6386', 'BCIN-7001', 'BCIN-7002', 'BCIN-7003'])
    expect(keys(r.units.filter((u) => u.hit === null))).toEqual(['BCIN-7004', 'BCIN-7008'])
    expect(r.leftOut.map((u) => [u.row.facts.key, u.reason.text])).toEqual([
      ['BCIN-7005', 'no In Progress transition'], ['BCIN-7006', 'rejected, not delivered'], ['BCIN-7007', 'transitions unreadable (CHANGELOG_UNREADABLE)'],
    ])
    expect(r.units.find((u) => u.row.facts.key === 'BCIN-6386').reason.text).toBe('In Progress 2026-11-13 → Done 2026-11-24: 10.8 days')
    expect(r.unitCount).toBe(6)
  })

  it('reads one release only; without a release it takes the newest release in the rows', () => {
    expect(run('delivery.lead-time', { release: '27.1' })).toMatchObject({ n: 1, median: 3, release: '27.1' })
    expect(run('delivery.lead-time', { release: undefined })).toMatchObject({ n: 1, release: '27.1' })
  })

  it('L2: without a release, a removed release (not tracked) is never the default', () => {
    expect(run('delivery.lead-time', { release: undefined, trackedReleases: ['26.12'] })).toMatchObject({ n: 4, release: '26.12' })
    expect(run('delivery.lead-time', { release: undefined, trackedReleases: [] })).toMatchObject({ state: 'error', release: null })
  })

  it('narrows by a row filter (kind, AI tested, project)', () => {
    const story = run('delivery.lead-time', { extraPredicate: (row) => row.facts.kind === 'er-story' })
    expect(story).toMatchObject({ n: 1, pending: 0 })
    expect(story.median).toBeCloseTo(LEAD_6386, 9)
    expect(run('delivery.lead-time', { extraPredicate: (row) => row.facts.aiTested }).n).toBe(2)
  })

  it('ignores the page time span (a delivery result is per release)', () => {
    expect(run('delivery.lead-time', { filter: { from: '2030-01-01', to: '2030-01-31' } }).n).toBe(4)
  })

  it('state comes from the release receipt: partial, failed, never collected', () => {
    expect(run('delivery.lead-time', { receipts: [receipt('26.12', 'partial')] })).toMatchObject({ state: 'partial', reasons: ['SOURCE_PARTIAL:delivery@26.12'] })
    expect(run('delivery.lead-time', { release: '27.2' })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:delivery@27.2', median: null, n: 0 })
    expect(computeOne('delivery.lead-time', [], { receipts: [receipt('26.12', 'error')], release: '26.12' })).toMatchObject({ state: 'error', reason: 'SOURCE_FAILED:delivery@26.12' })
    expect(computeOne('delivery.lead-time', [], { receipts: [] })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:delivery', median: null })
  })

  it('nothing measured yet is unavailable, not 0 days', () => {
    const open = ROWS.filter((row) => ['BCIN-7004', 'BCIN-7008'].includes(row.facts.key))
    expect(computeOne('delivery.lead-time', open, { receipts: RECEIPTS, release: '26.12' })).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE', median: null, pending: 2 })
  })

  it('without includeUnits, no unit lists', () => {
    const plain = computeOne('delivery.lead-time', ROWS, { receipts: RECEIPTS, release: '26.12' })
    expect(plain.units).toBeUndefined()
    expect(plain.leftOut).toBeUndefined()
  })
})

describe('delivery.stage-time.* (26.12): one duration result per stage', () => {
  it('dev: In Progress → Ready For Validation, median of 2, 2, 4, 6', () => {
    const r = run('delivery.stage-time.dev')
    expect(r).toMatchObject({ kind: 'duration', n: 4, median: 3, pending: 1, state: 'ok' })
    expect(r.leftOut.map((u) => [u.row.facts.key, u.reason.code])).toEqual([
      ['BCIN-7003', 'no-end'], ['BCIN-7005', 'no-end'], ['BCIN-7006', 'rejected'], ['BCIN-7007', 'unreadable'],
    ])
  })

  it('waiting for QA: Ready For Validation → Validation In Progress, median of 1, 1.5, 3', () => {
    expect(run('delivery.stage-time.wait')).toMatchObject({ n: 3, median: 1.5, pending: 2 })
  })

  it('validation: Validation In Progress → Done or Validated, median of 1, 1, 5.3', () => {
    const r = run('delivery.stage-time.validation')
    expect(r).toMatchObject({ n: 3, median: 1, pending: 2 })
    expect(r.leftOut.find((u) => u.row.facts.key === 'BCIN-7003').reason.text).toBe('no Validation In Progress transition')
  })
})

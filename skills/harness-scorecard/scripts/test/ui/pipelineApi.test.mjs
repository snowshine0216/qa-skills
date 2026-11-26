// The /api surface of T12-T13: the platformVersion and pipeline filters, knownPlatformVersions in the filter
// metadata, the pipeline and platform-version dimensions, and /api/tc-fail-frequency. Pure: apiResponse over a ledger.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { knownPlatformVersions } from '../../lib/ui/filterMeta.mjs'
import { attempt, legacyTc, receipt, tm } from '../metrics/taskMetricFixtures.mjs'

const receipts = ['areview-summary', 'areview-hand', 'areview-outcomes', 'areview-fix', 'github', 'taskmetrics', 'usage', 'qa-wdio-fix-jobs'].map((id) => receipt(id))
const R = (n, day, version) => ({ roundId: `grid@${version}#${n}`, platformVersion: version, runId: `grid:${day}`, date: day })
const [R1, R2, R3] = [R(1, '2026-11-20', '11.6.900.0100'), R(2, '2026-11-22', '11.6.1200.0167'), R(3, '2026-11-24', '11.6.1200.0167')]
const rows = [
  ...[R1, R2, R3].map((r) => tm(`run:${r.roundId}`, { ...r, type: 'review_run', agentVerdict: null, attempts: [attempt(1, 'orchestrate', 1, 60)] })),
  tm('f1', { ...R1, tcId: 'TC1_01' }), tm('f2', { ...R2, tcId: 'TC1_01' }), tm('f3', { ...R3, tcId: 'TC1_01' }), tm('f4', { ...R3, tcId: 'TC2_01' }),
  legacyTc('TC9_01', { platformVersion: '11.6.1200.0099', view: 'CustomAppWebTest' }),
]
const ledger = { rows, receipts }
const get = (path, query = '') => apiResponse(path, new URLSearchParams(query), ledger, '2026-11-30')

describe('knownPlatformVersions', () => {
  it('distinct facts.platformVersion, sorted numerically, newest first', () => {
    expect(knownPlatformVersions(rows)).toEqual(['11.6.1200.0167', '11.6.1200.0099', '11.6.900.0100'])
    expect(knownPlatformVersions([{ facts: { platformVersion: '2.10' } }, { facts: { platformVersion: '2.9' } }, { facts: {} }, { facts: { platformVersion: '2.10' } }])).toEqual(['2.10', '2.9'])
  })
})

describe('/api filters and metadata', () => {
  it('/api/results meta lists the known platform versions; /api/filters returns them with the pipelines', () => {
    expect(get('/api/results').body.meta.knownPlatformVersions).toEqual(['11.6.1200.0167', '11.6.1200.0099', '11.6.900.0100'])
    expect(get('/api/filters').body).toMatchObject({ knownPlatformVersions: ['11.6.1200.0167', '11.6.1200.0099', '11.6.900.0100'], knownPipelines: ['customapp', 'grid', 'libraryhome', 'reporteditor', 'subscription'] })
  })

  it('the platformVersion and pipeline filters narrow results and are echoed in meta.filter', () => {
    const { body } = get('/api/results', 'platformVersion=11.6.900.0100&pipeline=grid')
    expect(body.meta.filter).toEqual({ platformVersion: '11.6.900.0100', pipeline: 'grid' })
    expect(body.results.find((r) => r.metricId === 'cost.total:automation-review').value).toBe(2) // run record 1 + triage record 1
  })

  it('the breakdown route accepts the pipeline, platform-version and attempt dimensions', () => {
    ;['pipeline', 'platform-version', 'attempt'].forEach((dim) => expect(get('/api/breakdown', `metric=cost.total:automation-review&dim=${dim}`).status).toBe(200))
    const groups = get('/api/breakdown', 'metric=cost.total:automation-review&dim=platform-version').body.groups
    expect(groups.map((g) => g.key).sort()).toEqual(['11.6.1200.0167', '11.6.900.0100'])
  })
})

describe('/api/tc-fail-frequency', () => {
  it('lists the entries with the same filters, and limit', () => {
    const all = get('/api/tc-fail-frequency').body
    expect(all.entries.map((e) => [e.pipeline, e.tcId, e.failedRounds, e.roundsReviewed])).toEqual([['grid', 'TC1_01', 3, 3], ['customapp', 'TC9_01', 1, 1], ['grid', 'TC2_01', 1, 3]])
    expect(all.entries[0]).toMatchObject({ lastFailedAt: '2026-11-24', lastFailedPlatformVersion: '11.6.1200.0167', currentStreak: 3 })
    const narrowed = get('/api/tc-fail-frequency', 'platformVersion=11.6.1200.0167&limit=1').body
    expect(narrowed.entries.map((e) => [e.tcId, e.failedRounds, e.roundsReviewed])).toEqual([['TC1_01', 2, 2]])
    expect(narrowed.meta.filter).toEqual({ platformVersion: '11.6.1200.0167' })
    expect(get('/api/tc-fail-frequency', 'pipeline=customapp').body.entries.map((e) => e.tcId)).toEqual(['TC9_01'])
  })

  it('a bad limit is a 400, a bad date a 400, and the route reads nothing it does not need', () => {
    expect(get('/api/tc-fail-frequency', 'limit=abc').status).toBe(400)
    expect(get('/api/tc-fail-frequency', 'from=nope').status).toBe(400)
  })
})

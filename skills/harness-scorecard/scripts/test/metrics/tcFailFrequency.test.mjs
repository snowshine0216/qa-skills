// areview.tc-fail-frequency (SPEC D6, T13): failed rounds per (pipeline, TC). Pure.
import { describe, expect, it } from 'vitest'
import { tcFailFrequency } from '../../lib/metrics/tcFailFrequency.mjs'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { legacyTc, receipt, tm } from './taskMetricFixtures.mjs'

const round = (n, day, version = '11.6.1') => ({ roundId: `grid@${version}#${n}`, platformVersion: version, date: day, runId: `grid:${day}` })
const run = (r, jobs = ['J1']) => tm(`run:${r.roundId}`, { type: 'review_run', agentVerdict: null, ...r, tcId: null, jobs })
const fail = (r, tc, verdict = 'SCRIPT') => tm(`${r.roundId}:${tc}`, { ...r, tcId: tc, agentVerdict: verdict })

const R1 = round(1, '2026-11-20'); const R2 = round(2, '2026-11-22', '11.6.2'); const R3 = round(3, '2026-11-24', '11.6.2'); const R4 = round(4, '2026-11-26', '11.6.3')
const rows = [
  run(R1), run(R2), run(R3), run(R4),
  fail(R1, 'TC1_01'), fail(R2, 'TC1_01', 'PROD'), fail(R3, 'TC1_01', 'IMAGE'), fail(R3, 'TC1_01', 'IMAGE'), // a TC counts once per round
  fail(R1, 'TC2_01'), fail(R2, 'TC2_01'),
  fail(R4, 'TC3_01', 'ENV'),
]
const byTc = (out) => Object.fromEntries(out.map((e) => [e.tcId, e]))

describe('tcFailFrequency', () => {
  it('counts distinct failed rounds, over the reviewed rounds of the pipeline, sorted by failed rounds then rate', () => {
    const out = tcFailFrequency(rows)
    expect(out.map((e) => [e.tcId, e.failedRounds, e.roundsReviewed])).toEqual([['TC1_01', 3, 4], ['TC2_01', 2, 4], ['TC3_01', 1, 4]])
    expect(byTc(out).TC1_01).toMatchObject({ pipeline: 'grid', rate: 0.75, lastFailedAt: '2026-11-24', lastFailedPlatformVersion: '11.6.2', lastClass: 'IMAGE' })
  })

  it('tcName: the name of the newest failed round that has one, else an older one, else null', () => {
    const named = [run(R1), run(R2), { ...fail(R1, 'TC9_01'), facts: { ...fail(R1, 'TC9_01').facts, tcName: 'TC9_01 - old title' } },
      { ...fail(R2, 'TC9_01'), facts: { ...fail(R2, 'TC9_01').facts, tcName: 'TC9_01 - Border format' } }, fail(R2, 'TC8_01')]
    const out = byTc(tcFailFrequency(named))
    expect(out.TC9_01.tcName).toBe('TC9_01 - Border format')
    expect(out.TC8_01.tcName).toBeNull()
    const newestUnnamed = [...named, fail(R3, 'TC9_01'), run(R3)]
    expect(byTc(tcFailFrequency(newestUnnamed)).TC9_01.tcName).toBe('TC9_01 - Border format')
  })

  it('currentStreak: consecutive most recent reviewed rounds of the pipeline in which the TC failed', () => {
    const out = byTc(tcFailFrequency(rows))
    expect(out.TC1_01.currentStreak).toBe(0) // R4 reviewed, TC1_01 did not fail
    expect(out.TC3_01.currentStreak).toBe(1)
    const more = [...rows, fail(R4, 'TC1_01')]
    expect(byTc(tcFailFrequency(more)).TC1_01.currentStreak).toBe(4)
  })

  it('honours pipeline, platformVersion and date filters (the denominator narrows with them)', () => {
    expect(tcFailFrequency(rows, { filter: { platformVersion: '11.6.2' } }).map((e) => [e.tcId, e.failedRounds, e.roundsReviewed])).toEqual([['TC1_01', 2, 2], ['TC2_01', 1, 2]])
    expect(tcFailFrequency(rows, { filter: { from: '2026-11-23' } }).map((e) => e.tcId)).toEqual(['TC1_01', 'TC3_01'])
    expect(tcFailFrequency(rows, { filter: { pipeline: 'customapp' } })).toEqual([])
  })

  it('a pipeline keeps its own denominator', () => {
    const other = [tm('o1', { pipeline: 'customapp', roundId: 'customapp@1', runId: 'customapp:x', tcId: 'TC1_01', view: 'CustomAppWebTest' }), tm('o2', { type: 'review_run', agentVerdict: null, pipeline: 'customapp', roundId: 'customapp@1', runId: 'customapp:x', view: 'CustomAppWebTest' })]
    const out = tcFailFrequency([...rows, ...other])
    expect(out.filter((e) => e.tcId === 'TC1_01').map((e) => [e.pipeline, e.failedRounds, e.roundsReviewed]).sort()).toEqual([['customapp', 1, 1], ['grid', 3, 4]])
  })

  it('legacy pipeline-tc rows count distinct runIds, by the pipeline of their view; a run with task metrics is not counted twice', () => {
    const legacy = [
      legacyTc('TC7_01', { run: '2026-11-18', date: '2026-11-18', view: 'CustomAppWebTest' }), legacyTc('TC7_01', { run: '2026-11-19', date: '2026-11-19', view: 'CustomAppWebTest' }),
      legacyTc('TC8_01', { run: '2026-11-19', date: '2026-11-19', view: 'CustomAppWebTest', jiraKeys: ['BCIN-5'] }),
      legacyTc('TC1_01', { run: '2026-11-22', date: '2026-11-22', view: 'Grid', profile: 'grid' }), // its run (grid:2026-11-22) has task metrics
    ]
    const out = byTc(tcFailFrequency([...rows, ...legacy]))
    expect(out.TC7_01).toMatchObject({ pipeline: 'customapp', failedRounds: 2, roundsReviewed: 2, rate: 1, lastClass: 'script' })
    expect(out.TC8_01).toMatchObject({ failedRounds: 1, jira: 'BCIN-5', currentStreak: 1 })
    expect(out.TC1_01.failedRounds).toBe(3)
  })

  it('limit keeps the first N', () => {
    expect(tcFailFrequency(rows, { limit: 2 }).map((e) => e.tcId)).toEqual(['TC1_01', 'TC2_01'])
  })
})

describe('areview.tc-fail-frequency metric', () => {
  const opts = { receipts: ['areview-summary', 'taskmetrics'].map((id) => receipt(id)), asOf: '2026-11-30' }
  it('is a view: a count of entries, with the entries only when a limit is asked for', () => {
    expect(catalogEntry('areview.tc-fail-frequency')).toMatchObject({ kind: 'view', better: null })
    const plain = computeOne('areview.tc-fail-frequency', rows, opts)
    expect(plain).toMatchObject({ kind: 'view', state: 'ok', count: 3 })
    expect(plain.entries).toBeUndefined()
    expect(computeOne('areview.tc-fail-frequency', rows, { ...opts, limit: 1 }).entries).toHaveLength(1)
  })
  it('nothing to show is unavailable', () => {
    expect(computeOne('areview.tc-fail-frequency', [], opts)).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE' })
  })
  it('leaves out legacy MultiJob parent rows (R-NA-MULTIJOB, not assessed): multijobs are never analyzed (SPEC D2)', () => {
    const rows = [
      legacyTc('LibraryWeb_CustomApp_Multijob#job', { rule: 'R-NA-MULTIJOB', triage: 'not-assessed' }),
      legacyTc('TC7_01'),
    ]
    const tcs = tcFailFrequency(rows).map((r) => r.tcId)
    expect(tcs).toEqual(['TC7_01'])
  })
})

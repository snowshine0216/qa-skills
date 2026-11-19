// duration.per-run:areview (SPEC-scorecard-areview §4, T21): wall time per completed automation-review
// run, p50 / p90 and n, and the same per phase; a run not complete yet is pending. kind `duration`,
// as the turnarounds, in milliseconds. Pure.
import { describe, expect, it } from 'vitest'
import { DURATION_METRICS } from '../../lib/metrics/duration.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { allSources } from './fixtures.mjs'

const ID = 'duration.per-run:areview'
const ctx = (extra = {}) => ({ sources: allSources('areview-summary'), asOf: '2026-11-30', ...extra })
const run = (rows, extra) => DURATION_METRICS[ID](rows, ctx(extra))
const MIN = 60000
const at = (minutes) => new Date(Date.parse('2026-11-20T01:00:00Z') + minutes * MIN).toISOString().replace('.000Z', 'Z')

const runRow = (n, { minutes = 60, complete = true, phases = [['gather', 0, 5], ['judge', 5, 20]], date = '2026-11-20', startedAt = at(0) } = {}) => ({
  id: `areview-run:afternoon:${date}-${n}`, lane: 'areview-run', date, project: null, view: null, job: null, model: null,
  facts: {
    runId: `afternoon:${date}-${n}`, profile: 'afternoon', state: complete ? 're-rendered' : 'handed-off', complete,
    startedAt, endedAt: complete ? at(minutes) : null,
    phases: phases.map(([name, from, to]) => ({ name, startedAt: at(from), endedAt: at(to) })),
  },
  source: { kind: 'areview-run', ref: `output/automation-review/afternoon/${date}-${n}/run.json`, hash: null, readAt: '2026-11-30T00:00:00Z' },
  corrections: [], verdictOverride: null,
})

describe('duration.per-run:areview', () => {
  it('catalog: kind duration, lower is better, read from the run folders', () => {
    expect(catalogEntry(ID)).toMatchObject({ kind: 'duration', better: 'lower', requiredSources: ['areview-summary'] })
  })

  it('ok: p50 / p90 over completed runs (value = p50), n, ms; per phase the same, a repeated phase summed', () => {
    const rows = [10, 20, 30, 40, 50].map((m, i) => runRow(i + 2, { minutes: m }))
    const twice = runRow(9, { minutes: 70, phases: [['render', 0, 1], ['render', 60, 63]] })
    const out = run([...rows, twice])
    expect(out).toMatchObject({ state: 'ok', kind: 'duration', unit: 'ms', n: 6, pending: 0, tooFew: false, p50: 35 * MIN, median: 35 * MIN, value: 35 * MIN, p90: 60 * MIN })
    expect(out.phases.gather).toEqual({ p50: 5 * MIN, p90: 5 * MIN, n: 5 })
    expect(out.phases.render).toEqual({ p50: 4 * MIN, p90: 4 * MIN, n: 1 })
  })

  it('pending: a run that is not complete is counted apart, never timed', () => {
    const out = run([runRow(2, { minutes: 30 }), runRow(3, { complete: false })])
    expect(out).toMatchObject({ n: 1, pending: 1, p50: 30 * MIN, tooFew: true })
  })

  it('a complete run without a recorded start is left out and counted in notes.dropped', () => {
    const out = run([runRow(2, { minutes: 30 }), runRow(3, { startedAt: null })])
    expect(out).toMatchObject({ n: 1, notes: { dropped: { missingTime: 1 } } })
  })

  it('unavailable: no completed run (nothing to measure), even with pending runs', () => {
    expect(run([runRow(2, { complete: false })])).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE', value: null, n: 0, pending: 1 })
    expect(run([])).toMatchObject({ state: 'unavailable', value: null })
  })

  it('the filter narrows runs by their review date', () => {
    const rows = [runRow(2, { minutes: 30 }), runRow(3, { minutes: 90, date: '2026-11-25' })]
    expect(run(rows, { unitFilter: (row) => row.date >= '2026-11-25' })).toMatchObject({ n: 1, p50: 90 * MIN })
  })

  it('error: the run folders were not read', () => {
    expect(DURATION_METRICS[ID]([runRow(2)], { sources: new Map(), asOf: '2026-11-30' })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:areview-summary', value: null })
  })

  it('--trace units carry each run\'s wall time', () => {
    const out = run([runRow(2, { minutes: 30 })], { includeUnits: true })
    expect(out.units).toEqual([expect.objectContaining({ rowId: 'areview-run:afternoon:2026-11-20-2', ms: 30 * MIN, hit: null })])
  })
})

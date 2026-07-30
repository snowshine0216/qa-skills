// The cross-run index L0 reads — PURE.
//
// The index answers "what runs exist, across every feature and both skills", and
// it has exactly one hard rule: LISTING and AGGREGATING are different acts.
// Every run is listed. Only eligible runs are aggregated. A run excluded from an
// aggregate must be visible in the listing carrying WHY, because the failure
// this whole plan exists to remove is the run that is simply absent.
import { describe, it, expect } from 'vitest'
import { UNKNOWN_FINGERPRINT } from '../digest.mjs'
import { ELIGIBILITY } from '../eligibility.mjs'
import { aggregateMetric, buildCrossRunIndex } from '../crossRunIndex.mjs'

const SKILL = 'qa-plan-orchestrator'

const run = (overrides = {}) => ({
  skill: SKILL,
  feature: 'BCIN-8194',
  run_id: '20260728T034041Z-020d2b9d',
  run_key: '020d2b9d',
  status: 'finalized',
  started_at: '2026-07-28T03:40:41.000Z',
  finalized_at: '2026-07-28T11:45:02.553Z',
  version: '0.15.56.0',
  fingerprint: 'bbbbbbbbbbbb',
  feature_type: 'parity-port',
  gate_verdict: 'pass',
  gate_violations: 0,
  indexed: true,
  index_reason: null,
  metrics: {},
  ...overrides,
})

// The four BCIN-8194 runs as they actually sit on disk: two pre-S0 with no
// version stamp, one stamped-and-abandoned, one stamped-and-finalized.
const BCIN_8194 = [
  run({ run_id: '20260717T011413Z-6d796d22', version: null, fingerprint: UNKNOWN_FINGERPRINT, gate_verdict: 'fail', gate_violations: 14 }),
  run({ run_id: '20260724T084616Z-bd9fc994', version: null, fingerprint: UNKNOWN_FINGERPRINT, gate_verdict: 'fail', gate_violations: 15 }),
  run({ run_id: '20260727T111947Z-b9510658', version: '0.15.53.0', fingerprint: 'aaaaaaaaaaaa', status: 'abandoned', finalized_at: null, gate_verdict: 'fail', gate_violations: 2 }),
  run({ run_id: '20260728T034041Z-020d2b9d', gate_verdict: 'fail', gate_violations: 4 }),
]

const FLOOR = '0.15.53.0'

describe('buildCrossRunIndex — listing', () => {
  it('groups every run of one feature under one feature entry', () => {
    const index = buildCrossRunIndex(BCIN_8194, { floor: FLOOR })
    expect(index.features).toHaveLength(1)
    expect(index.features[0]).toMatchObject({ skill: SKILL, feature: 'BCIN-8194', run_count: 4 })
    expect(index.features[0].runs.map((row) => row.run_id)).toEqual(BCIN_8194.map((row) => row.run_id))
  })

  it('lists the two unstamped pre-S0 runs rather than dropping them', () => {
    const listed = buildCrossRunIndex(BCIN_8194, { floor: FLOOR }).features[0].runs.map((row) => row.run_id)
    expect(listed).toContain('20260717T011413Z-6d796d22')
    expect(listed).toContain('20260724T084616Z-bd9fc994')
  })

  it('separates the same feature key under two different skills', () => {
    const index = buildCrossRunIndex(
      [run(), run({ skill: 'qa-browser-test', run_id: '20260728T100433Z-e4466533' })],
      { floor: FLOOR },
    )
    expect(index.features.map((entry) => entry.skill)).toEqual(['qa-browser-test', SKILL])
  })

  it('orders features by skill then feature, and runs by id, so two builds diff cleanly', () => {
    const index = buildCrossRunIndex(
      [run({ feature: 'BCVE-8234' }), run({ feature: 'BCED-4819' }), run({ feature: 'BCIN-8171' })],
      { floor: FLOOR },
    )
    expect(index.features.map((entry) => entry.feature)).toEqual(['BCED-4819', 'BCIN-8171', 'BCVE-8234'])
  })

  it('counts runs by status across every feature', () => {
    expect(buildCrossRunIndex(BCIN_8194, { floor: FLOOR }).totals.by_status)
      .toEqual({ abandoned: 1, finalized: 3 })
  })

  // `latest` is written only on finalize, so an abandoned run is never behind it.
  // The index enumerates directories precisely so it does not inherit that blind
  // spot, and naming the newest FINALIZED run keeps the pointer's meaning intact.
  it('names the newest finalized run as the feature latest, never an abandoned one', () => {
    expect(buildCrossRunIndex(BCIN_8194, { floor: FLOOR }).features[0].latest_finalized_run_id)
      .toBe('20260728T034041Z-020d2b9d')
  })

  it('reports a null latest for a feature whose only run never finalized', () => {
    const index = buildCrossRunIndex([run({ status: 'abandoned', finalized_at: null })], { floor: FLOOR })
    expect(index.features[0].latest_finalized_run_id).toBeNull()
  })
})

describe('buildCrossRunIndex — eligibility', () => {
  const index = () => buildCrossRunIndex(BCIN_8194, { floor: FLOOR })

  it('admits only the two stamped runs to the metric population', () => {
    expect(index().totals.metrics_population).toBe(2)
    expect(index().totals.runs).toBe(4)
  })

  it('marks each listed run with whether its numbers were admitted, and why not', () => {
    const rows = index().features[0].runs
    const byId = Object.fromEntries(rows.map((row) => [row.run_id, row]))

    expect(byId['20260728T034041Z-020d2b9d'].metrics_admitted).toBe(true)
    expect(byId['20260717T011413Z-6d796d22'].metrics_admitted).toBe(false)
    expect(byId['20260717T011413Z-6d796d22'].eligibility.verdict).toBe(ELIGIBILITY.UNSTAMPED)
    expect(byId['20260717T011413Z-6d796d22'].eligibility.reason).toBeTruthy()
  })

  it('counts exclusions by verdict so unstamped and below-floor stay distinguishable', () => {
    expect(index().totals.excluded_by_verdict).toEqual({ [ELIGIBILITY.UNSTAMPED]: 2 })
  })

  it('excludes a below-floor run from the population while still listing it', () => {
    const below = buildCrossRunIndex([...BCIN_8194, run({ run_id: '20260701T000000Z-cccccccc', version: '0.15.49', fingerprint: 'cccccccccccc' })], { floor: FLOOR })
    expect(below.features[0].run_count).toBe(5)
    expect(below.totals.metrics_population).toBe(2)
    expect(below.totals.excluded_by_verdict[ELIGIBILITY.BELOW_FLOOR]).toBe(1)
  })

  // The whole point of the floor: raising it changes what is aggregated and
  // changes NOTHING about what is listed.
  it('raising the floor shrinks the population and leaves the listing identical', () => {
    const low = buildCrossRunIndex(BCIN_8194, { floor: '0.15.53.0' })
    const high = buildCrossRunIndex(BCIN_8194, { floor: '0.15.56.0' })
    expect(low.totals.runs).toBe(high.totals.runs)
    expect(low.features[0].runs.map((row) => row.run_id)).toEqual(high.features[0].runs.map((row) => row.run_id))
    expect(low.totals.metrics_population).toBe(2)
    expect(high.totals.metrics_population).toBe(1)
  })

  it('records the configured floor on the index so a reader can see what was applied', () => {
    expect(buildCrossRunIndex(BCIN_8194, { floor: FLOOR }).floor).toBe(FLOOR)
    expect(buildCrossRunIndex(BCIN_8194, {}).floor).toBeNull()
  })
})

describe('buildCrossRunIndex — cohorts', () => {
  // The load-bearing assertion. Two runs whose fingerprint is the `unknown`
  // sentinel share only the property of being unstamped. `'unknown' ===
  // 'unknown'` is true, so a plain group-by would report them as one cohort and
  // present an assumption as a finding.
  it('never forms a cohort out of unknown-fingerprint runs', () => {
    const index = buildCrossRunIndex(BCIN_8194, { floor: null })
    expect(index.cohorts.map((cohort) => cohort.cohort_key)).not.toContain(UNKNOWN_FINGERPRINT)
    expect(index.cohorts.map((cohort) => cohort.cohort_key)).not.toContain(null)
  })

  it('groups two eligible runs that share a real fingerprint', () => {
    const paired = [
      run({ run_id: '20260728T000000Z-aaaaaaaa', fingerprint: 'shared000000' }),
      run({ run_id: '20260729T000000Z-bbbbbbbb', fingerprint: 'shared000000' }),
    ]
    const index = buildCrossRunIndex(paired, { floor: FLOOR })
    expect(index.cohorts).toEqual([{
      cohort_key: 'shared000000',
      run_count: 2,
      runs: ['20260728T000000Z-aaaaaaaa', '20260729T000000Z-bbbbbbbb'],
    }])
  })

  it('reports eligible-but-uncohortable runs in their own bucket rather than silently', () => {
    const index = buildCrossRunIndex(
      [run({ run_id: '20260728T000000Z-nosha000', fingerprint: UNKNOWN_FINGERPRINT })],
      { floor: FLOOR },
    )
    expect(index.cohorts).toEqual([])
    expect(index.uncohorted).toEqual(['20260728T000000Z-nosha000'])
  })

  it('orders cohorts by key so two builds of one input diff cleanly', () => {
    const index = buildCrossRunIndex(
      [run({ run_id: 'r-b', fingerprint: 'ffffffffffff' }), run({ run_id: 'r-a', fingerprint: '000000000000' })],
      { floor: FLOOR },
    )
    expect(index.cohorts.map((cohort) => cohort.cohort_key)).toEqual(['000000000000', 'ffffffffffff'])
  })
})

describe('buildCrossRunIndex — durable record size', () => {
  // Carried through per RUN and never summed. The budget is a per-record one, so
  // a feature total would answer a question nobody asked while hiding the run
  // that blew it — and the interesting reading is the TREND down a feature's
  // runs, which needs each run's own number beside it.
  it('carries each run\'s record size through to the index row', () => {
    const index = buildCrossRunIndex([run({ durable_bytes: 103_476 })], { floor: FLOOR })

    expect(index.features[0].runs[0].durable_bytes).toBe(103_476)
  })

  // Null for a run nothing measured, never 0 — same rule as the index row it
  // comes from. A run with no record has an unknown size, and a 0 would render
  // as a record that exists and is empty.
  it.each([[undefined], [null]])('reports a null size when the row carries %s', (value) => {
    const index = buildCrossRunIndex([run({ durable_bytes: value })], { floor: FLOOR })

    expect(index.features[0].runs[0].durable_bytes).toBeNull()
  })
})

describe('buildCrossRunIndex — un-indexed runs', () => {
  // A run directory with no durable record has no gate verdict and no metrics.
  // It is still a run, and hiding it would make the index disagree with `ls`.
  it('lists a run with no durable record, carrying the reason it has no numbers', () => {
    const index = buildCrossRunIndex(
      [run({ run_id: '20260726T000000Z-nodurable', indexed: false, index_reason: 'no durable record', gate_verdict: null, metrics: null })],
      { floor: FLOOR },
    )
    expect(index.features[0].run_count).toBe(1)
    expect(index.features[0].runs[0].indexed).toBe(false)
    expect(index.features[0].runs[0].index_reason).toBe('no durable record')
  })

  it('keeps an un-indexed run out of the metric population even when its version passes the floor', () => {
    const index = buildCrossRunIndex(
      [run({ run_id: '20260726T000000Z-nodurable', indexed: false, index_reason: 'no durable record', metrics: null })],
      { floor: FLOOR },
    )
    expect(index.totals.metrics_population).toBe(0)
    expect(index.totals.un_indexed).toBe(1)
  })
})

describe('buildCrossRunIndex — hygiene', () => {
  it('is deterministic: two builds of one input are byte-identical', () => {
    const once = JSON.stringify(buildCrossRunIndex(BCIN_8194, { floor: FLOOR }))
    const twice = JSON.stringify(buildCrossRunIndex(BCIN_8194, { floor: FLOOR }))
    expect(once).toBe(twice)
  })

  it('does not mutate the rows it is given', () => {
    const rows = BCIN_8194.map((row) => ({ ...row }))
    const snapshot = JSON.parse(JSON.stringify(rows))
    buildCrossRunIndex(rows, { floor: FLOOR })
    expect(rows).toEqual(snapshot)
  })

  it('builds an empty index rather than throwing when nothing is on disk', () => {
    const index = buildCrossRunIndex([], { floor: FLOOR })
    expect(index.features).toEqual([])
    expect(index.totals).toMatchObject({ runs: 0, features: 0, metrics_population: 0 })
  })

  it('drops a row with no run identity instead of filing it under an invented feature', () => {
    expect(buildCrossRunIndex([{ skill: SKILL, feature: null, run_id: 'x' }], { floor: FLOOR }).totals.runs).toBe(0)
  })
})

describe('aggregateMetric', () => {
  const withMetric = (id, value, overrides = {}) =>
    run({ metrics: { [id]: { value, measurable: true, reason: null } }, ...overrides })

  it('aggregates only over admitted runs', () => {
    const rows = [
      withMetric('stages_ran', 14),
      withMetric('stages_ran', 10),
      withMetric('stages_ran', 999, { run_id: 'pre-s0', version: null, fingerprint: UNKNOWN_FINGERPRINT }),
    ]
    const index = buildCrossRunIndex(rows, { floor: FLOOR })
    expect(aggregateMetric(index, 'stages_ran')).toEqual({ n: 2, sum: 24, min: 10, max: 14, mean: 12 })
  })

  it('skips an unmeasurable field rather than counting it as zero', () => {
    const index = buildCrossRunIndex(
      [withMetric('stages_ran', 14), run({ run_id: 'r2', metrics: { stages_ran: { value: null, measurable: false, reason: 'no trace' } } })],
      { floor: FLOOR },
    )
    expect(aggregateMetric(index, 'stages_ran')).toEqual({ n: 1, sum: 14, min: 14, max: 14, mean: 14 })
  })

  it('reports n=0 rather than NaN when nothing is admitted', () => {
    const index = buildCrossRunIndex([run({ version: null, fingerprint: UNKNOWN_FINGERPRINT })], { floor: FLOOR })
    expect(aggregateMetric(index, 'stages_ran')).toEqual({ n: 0, sum: null, min: null, max: null, mean: null })
  })

  it('ignores a non-numeric metric value rather than coercing it', () => {
    const index = buildCrossRunIndex([withMetric('llm_tokens_source', 'estimated')], { floor: FLOOR })
    expect(aggregateMetric(index, 'llm_tokens_source').n).toBe(0)
  })
})

// areview.script-precision and areview.image-precision (SPEC-scorecard-areview §4 rows 2-3, T20, T22a).
// SCRIPT: hit = fix green 14 days, a test-changed-only clearance, or a hand verdict that is not
// product (FAIL SCRIPT / PASS); a miss is later product evidence. IMAGE: hit = your answer (the
// "baseline updated and green" source does not exist in the ledger yet) or a raw hand PASS; a miss is
// a raw hand FAIL SCRIPT or FAIL PRODUCT, or later product evidence. A test-changed-only clearance suspends an IMAGE call: out of k, n
// and pending, counted as `suspended`, traced, until a hand verdict or your answer settles it. Pure.
import { describe, expect, it } from 'vitest'
import { PIPELINE_METRICS } from '../../lib/metrics/pipeline.mjs'
import { traceOf } from '../../lib/metrics/trace.mjs'
import { imageCallUnits } from '../../lib/metrics/classPrecision.mjs'
import { allSources, defect, fix, tc } from './fixtures.mjs'
import { ar, clearanceRow } from './clearanceFixtures.mjs'

const AREVIEW_SOURCES = ['areview-summary', 'areview-hand', 'areview-outcomes']
const ctx = { sources: allSources(...AREVIEW_SOURCES, 'jira', 'github', 'qa-wdio-fix-jobs', 'areview-fix'), asOf: '2026-11-20' }
const run = (id, rows, extra = {}) => PIPELINE_METRICS[id](rows, { ...ctx, ...extra })
const numbers = ({ state, k, n, pending, suspended }) => ({ state, k, n, pending, ...(suspended === undefined ? {} : { suspended }) })
const owner = (row, to) => ({ ...row, verdictOverride: to, corrections: [{ field: 'verdict', to, reason: 'r', at: '2026-11-10T00:00:00Z' }] })
const realDefect = (key, tcId) => defect(key, { tcs: [tcId], resolution: 'Done', mergedPrs: 1 }, { date: '2026-11-03' })

describe('areview.script-precision: when it says SCRIPT, is it script?', () => {
  const script = (id, facts = {}) => ar(id, { triage: 'script', ...facts })

  it('hits: a non-product hand verdict, a script fix green 14 days, a test-changed-only clearance', () => {
    const rows = [
      script('S1', { hand: 'hand-pass', handVerdict: 'FAIL SCRIPT' }),
      script('S2'), fix('S2', { outcome: 'green' }, { date: '2026-11-02' }),
      script('S3'), clearanceRow(script('S3').id, { callClass: 'SCRIPT' }),
    ]
    expect(numbers(run('areview.script-precision', rows))).toEqual({ state: 'ok', k: 3, n: 3, pending: 0 })
  })

  it('misses: a product hand verdict, later product evidence (fix bounce, real defect), a known product issue', () => {
    const rows = [
      script('S4', { hand: 'product' }),
      script('S5'), fix('S5', { bounced: true, bouncedAt: '2026-11-02' }),
      script('S6', { jiraKeys: ['BCIN-6'] }), realDefect('BCIN-6', 'S6'),
      script('S7', { known: true }),
    ]
    expect(numbers(run('areview.script-precision', rows))).toEqual({ state: 'ok', k: 0, n: 4, pending: 0 })
  })

  it('later product evidence outranks a script fix and a clearance', () => {
    const rows = [script('S8'), fix('S8', { outcome: 'green' }, { date: '2026-11-02' }), realDefect('BCIN-8', 'S8'), clearanceRow(script('S8').id, { callClass: 'SCRIPT' })]
    expect(numbers(run('areview.script-precision', rows))).toEqual({ state: 'ok', k: 0, n: 1, pending: 0 })
  })

  it('your answer wins (not real = the call was right), then the 7-day hand match', () => {
    expect(numbers(run('areview.script-precision', [owner(script('S9', { hand: 'product' }), 'not-real')]))).toEqual({ state: 'ok', k: 1, n: 1, pending: 0 })
    expect(numbers(run('areview.script-precision', [owner(script('S10', { hand: 'hand-pass' }), 'real')]))).toEqual({ state: 'ok', k: 0, n: 1, pending: 0 })
    const nearby = [script('S11'), ar('S11', { triage: 'possible-prod', hand: 'hand-pass' }, '2026-11-04')]
    expect(numbers(run('areview.script-precision', nearby))).toEqual({ state: 'ok', k: 1, n: 1, pending: 0 })
  })

  it('pending while nothing settled it; only areview SCRIPT first calls; non-settling clearances wait', () => {
    const rows = [script('S12'), script('S13'), clearanceRow(script('S13').id, { attribution: 'both', callClass: 'SCRIPT' }), tc('G1', { triage: 'script', hand: 'hand-pass', inSummary: true }), ar('P1', { triage: 'possible-prod', hand: 'hand-pass' })]
    expect(numbers(run('areview.script-precision', rows))).toEqual({ state: 'unavailable', k: 0, n: 0, pending: 2 })
  })

  it('the clearance that settled a call is in --trace', () => {
    const result = run('areview.script-precision', [script('S14'), clearanceRow(script('S14').id, { callClass: 'SCRIPT', n: 4 })], { includeUnits: true })
    expect(traceOf(result).hits[0].settlement).toMatchObject({ by: 'clearance', ref: 'output/automation-review/registry/outcomes.jsonl#L4', commits: 'aaaaaaa1..bbbbbbb2' })
  })

  it('unavailable with no SCRIPT calls; an error without the areview outcomes receipt', () => {
    expect(run('areview.script-precision', [])).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE' })
    expect(PIPELINE_METRICS['areview.script-precision']([], { ...ctx, sources: allSources('areview-summary', 'areview-hand') })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:areview-outcomes' })
  })
})

describe('areview.image-precision: when it says IMAGE, is it only a baseline change?', () => {
  const image = (id, facts = {}) => ar(id, { triage: 'image', ...facts })

  it('your answer and non-product hand verdicts hit; product evidence misses; the rest is pending', () => {
    const rows = [
      owner(image('I1'), 'not-real'), image('I2', { hand: 'hand-pass', handVerdict: 'PASS' }),
      image('I3', { hand: 'product', handVerdict: 'FAIL PRODUCT' }), image('I4', { jiraKeys: ['BCIN-4'] }), realDefect('BCIN-4', 'I4'),
      image('I5'),
    ]
    expect(numbers(run('areview.image-precision', rows))).toEqual({ state: 'ok', k: 2, n: 4, pending: 1, suspended: 0 })
  })

  it('a test-changed-only clearance suspends the call: out of k, n and pending, counted and traced', () => {
    const rows = [image('I6', { hand: 'hand-pass', handVerdict: 'PASS' }), image('I7'), clearanceRow(image('I7').id, { callClass: 'IMAGE', n: 9 })]
    const result = run('areview.image-precision', rows, { includeUnits: true })
    expect(numbers(result)).toEqual({ state: 'ok', k: 1, n: 1, pending: 0, suspended: 1 })
    expect(traceOf(result).suspended).toEqual([{
      rowId: image('I7').id, corrected: false, source: image('I7').source,
      settlement: expect.objectContaining({ by: 'clearance', suspended: true, ref: 'output/automation-review/registry/outcomes.jsonl#L9', commits: 'aaaaaaa1..bbbbbbb2' }),
    }])
    expect(result.leftOut).toEqual([expect.objectContaining({ rowId: image('I7').id, reason: { code: 'SUSPENDED', text: expect.stringContaining('outcomes.jsonl#L9') } })])
  })

  it('later product evidence does not end a suspension; a hand verdict or your answer settles it', () => {
    const cleared = (row) => [row, clearanceRow(row.id, { callClass: 'IMAGE' })]
    expect(numbers(run('areview.image-precision', [...cleared(image('I8', { jiraKeys: ['BCIN-8'] })), realDefect('BCIN-8', 'I8')]))).toMatchObject({ n: 0, suspended: 1 })
    expect(numbers(run('areview.image-precision', cleared(image('I9', { hand: 'hand-pass', handVerdict: 'PASS' }))))).toEqual({ state: 'ok', k: 1, n: 1, pending: 0, suspended: 0 })
    expect(numbers(run('areview.image-precision', cleared(owner(image('I10'), 'real'))))).toEqual({ state: 'ok', k: 0, n: 1, pending: 0, suspended: 0 })
    const nearby = [...cleared(image('I11')), ar('I11', { triage: 'image', hand: 'product', handVerdict: 'FAIL PRODUCT' }, '2026-11-03')]
    expect(numbers(run('areview.image-precision', nearby))).toEqual({ state: 'ok', k: 0, n: 2, pending: 0, suspended: 0 })
  })

  it('only test-changed-only suspends, and only when observed on or after the call', () => {
    ;['product-changed-only', 'both', 'neither', null].forEach((attribution) =>
      expect([attribution, numbers(run('areview.image-precision', [image('I12'), clearanceRow(image('I12').id, { attribution, callClass: 'IMAGE' })]))])
        .toEqual([attribution, { state: 'unavailable', k: 0, n: 0, pending: 1, suspended: 0 }]))
    expect(numbers(run('areview.image-precision', [image('I13'), clearanceRow(image('I13').id, { date: '2026-10-30', callClass: 'IMAGE' })]))).toMatchObject({ pending: 1, suspended: 0 })
  })

  it('the suspended count follows the filters (a filtered-out call is not counted)', () => {
    const rows = [image('I14'), clearanceRow(image('I14').id, { callClass: 'IMAGE' })]
    expect(run('areview.image-precision', rows, { unitFilter: () => false }).suspended).toBe(0)
  })

  // Owner answer 1 to Checkpoint E (2026-11-19): IMAGE reads the raw hand verdict, not the shared normalizer
  // that folds FAIL SCRIPT into hand-pass. PASS = hit; FAIL SCRIPT and FAIL PRODUCT = miss.
  it('a hand FAIL SCRIPT on an IMAGE call is a miss: the call\'s own, an inherited one, one within 7 days', () => {
    const failScript = { hand: 'hand-pass', handVerdict: 'FAIL SCRIPT' }
    expect(numbers(run('areview.image-precision', [image('I15', failScript)]))).toEqual({ state: 'ok', k: 0, n: 1, pending: 0, suspended: 0 })
    expect(numbers(run('areview.image-precision', [image('I16', { ...failScript, inherited: true })]))).toEqual({ state: 'ok', k: 0, n: 1, pending: 0, suspended: 0 })
    const nearby = [image('I17'), ar('I17', { triage: 'possible-prod', ...failScript }, '2026-11-04')]
    expect(numbers(run('areview.image-precision', nearby))).toMatchObject({ k: 0, n: 1, pending: 0 })
    const passNearby = [image('I18'), ar('I18', { triage: 'possible-prod', hand: 'hand-pass', handVerdict: 'PASS' }, '2026-11-04')]
    expect(numbers(run('areview.image-precision', passNearby))).toMatchObject({ k: 1, n: 1, pending: 0 })
  })

  it('a FAIL SCRIPT ends a suspension as a miss; a normalized hand-pass without a raw verdict settles nothing', () => {
    const rows = [image('I19', { hand: 'hand-pass', handVerdict: 'FAIL SCRIPT' }), clearanceRow(image('I19').id, { callClass: 'IMAGE' })]
    expect(numbers(run('areview.image-precision', rows))).toEqual({ state: 'ok', k: 0, n: 1, pending: 0, suspended: 0 })
    expect(numbers(run('areview.image-precision', [image('I20', { hand: 'hand-pass' })]))).toMatchObject({ n: 0, pending: 1 })
  })

  it('Grok IMAGE rows are not in the areview metric', () => {
    expect(numbers(run('areview.image-precision', [tc('G2', { triage: 'image', hand: 'hand-pass', inSummary: true })]))).toMatchObject({ n: 0, pending: 0 })
  })
})

// T22b, owner answer 3 to Checkpoint E: "baseline updated and green". An IMAGE call whose clearance (its pass seen)
// says every Spectre shot's baseline was set at or after the failure is a hit, traced. Later product evidence still
// misses; a suspending clearance keeps the call suspended (owner, 2026-11-19); updated false or null settles nothing.
describe('areview.image-precision: baseline updated and green (T22b)', () => {
  const image = (id, facts = {}) => ar(id, { triage: 'image', ...facts })
  const baseline = (updated) => ({ updated, shots: [{ key: 'wdio_ci-reset-tc1-grid', failTestId: 100, baselineTestId: updated === null ? null : updated ? 140 : 90, baselineUpdatedAt: updated === null ? null : '2026-11-03T01:00:00Z' }] })
  const greened = (row, updated, extra = {}) => [row, clearanceRow(row.id, { attribution: 'product-changed-only', callClass: 'IMAGE', baseline: baseline(updated), n: 7, ...extra })]

  it('baseline updated and green hits, traced with the clearance line and the shots', () => {
    const result = run('areview.image-precision', greened(image('B1'), true), { includeUnits: true })
    expect(numbers(result)).toEqual({ state: 'ok', k: 1, n: 1, pending: 0, suspended: 0 })
    expect(traceOf(result).hits[0].settlement).toMatchObject({
      by: 'baseline', ref: 'output/automation-review/registry/outcomes.jsonl#L7', attribution: 'product-changed-only',
      baseline: [{ key: 'wdio_ci-reset-tc1-grid', failTestId: 100, baselineTestId: 140 }],
    })
  })

  it('an older baseline or an unknown one settles nothing (pending)', () => {
    expect(numbers(run('areview.image-precision', greened(image('B2'), false)))).toMatchObject({ n: 0, pending: 1 })
    expect(numbers(run('areview.image-precision', greened(image('B3'), null)))).toMatchObject({ n: 0, pending: 1 })
  })

  it('later product evidence outranks it (a miss); a hand verdict or your answer comes first', () => {
    expect(numbers(run('areview.image-precision', [...greened(image('B4', { jiraKeys: ['BCIN-4'] }), true), realDefect('BCIN-4', 'B4')]))).toMatchObject({ k: 0, n: 1 })
    expect(numbers(run('areview.image-precision', greened(image('B5', { hand: 'product', handVerdict: 'FAIL PRODUCT' }), true)))).toMatchObject({ k: 0, n: 1 })
    expect(numbers(run('areview.image-precision', greened(owner(image('B6'), 'real'), true)))).toMatchObject({ k: 0, n: 1 })
  })

  it('a test-changed-only clearance with an updated baseline stays suspended (owner, 2026-11-19)', () => {
    expect(numbers(run('areview.image-precision', greened(image('B7'), true, { attribution: 'test-changed-only' })))).toMatchObject({ k: 0, n: 0, pending: 0, suspended: 1 })
  })

  it('a clearance observed before the call does not count', () => {
    expect(numbers(run('areview.image-precision', greened(image('B8'), true, { date: '2026-10-30' })))).toMatchObject({ n: 0, pending: 1 })
  })
})

// SPEC-areview-metric-fixes ask 3: pending IMAGE calls say they are asked in Needs your input, and the
// card's "Only a baseline change" answer (verdict not-real) makes the call a hit.
describe('areview.image-precision: pending reason and the image-call answer', () => {
  const image = (id, facts = {}) => ar(id, { triage: 'image', ...facts })

  it('a pending IMAGE unit carries the IMAGE_PENDING reason', () => {
    const result = run('areview.image-precision', [image('Q1')], { includeUnits: true })
    expect(result.units).toEqual([expect.objectContaining({
      rowId: image('Q1').id, hit: null, reason: { code: 'IMAGE_PENDING', text: 'no hand verdict that settles it and no baseline update yet · asked in Needs your input' },
    })])
  })

  it('verdict not-real ("Only a baseline change") is a hit; real is a miss', () => {
    expect(numbers(run('areview.image-precision', [owner(image('Q2'), 'not-real')]))).toEqual({ state: 'ok', k: 1, n: 1, pending: 0, suspended: 0 })
    expect(numbers(run('areview.image-precision', [owner(image('Q3'), 'real')]))).toEqual({ state: 'ok', k: 0, n: 1, pending: 0, suspended: 0 })
  })

  const imageAnswer = (row, to) => ({ ...row, facts: { ...row.facts, imageVerdict: to }, corrections: [{ field: 'facts.imageVerdict', to, reason: 'r', at: '2026-11-10T00:00:00Z' }] })
  it('the card answer (facts.imageVerdict) settles the call: baseline is a hit, not-baseline a miss', () => {
    expect(numbers(run('areview.image-precision', [imageAnswer(image('Q6'), 'baseline')]))).toEqual({ state: 'ok', k: 1, n: 1, pending: 0, suspended: 0 })
    expect(numbers(run('areview.image-precision', [imageAnswer(image('Q7'), 'not-baseline')]))).toEqual({ state: 'ok', k: 0, n: 1, pending: 0, suspended: 0 })
  })
  it('"More than a baseline change" is not product evidence: prod recall and misclassified do not move', () => {
    const rows = [imageAnswer(image('Q8', { hand: 'fallback', handVerdict: 'INCONCLUSIVE (x)' }), 'not-baseline')]
    for (const id of ['areview.prod-recall-observed', 'areview.misclassified']) expect(run(id, rows).unitCount).toBe(0)
  })

  it('imageCallUnits: the areview-scoped units the metric counts (Grok rows out)', () => {
    const units = imageCallUnits([image('Q4'), owner(image('Q5'), 'not-real'), tc('G3', { triage: 'image', inSummary: true })])
    expect(units.map((u) => [u.row.id, u.hit])).toEqual([[image('Q4').id, null], [image('Q5').id, true]])
  })
})

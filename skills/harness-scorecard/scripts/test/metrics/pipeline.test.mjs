import { describe, expect, it } from 'vitest'
import { PIPELINE_METRICS } from '../../lib/metrics/pipeline.mjs'
import { allSources, defect, fix, GROK_SOURCES, tc } from './fixtures.mjs'

const ctx = { sources: allSources(...GROK_SOURCES, 'jira'), asOf: '2026-11-14' }
const run = (id, rows, c = ctx) => PIPELINE_METRICS[id](rows, c)

describe('a later hand revision on the review page counts as a false first call', () => {
  it('revised from script to possible-prod: a proven product issue the first call missed', () => {
    const rows = [tc('A', { triage: 'script', finalTriage: 'possible-prod' }), tc('B', { triage: 'image', finalTriage: 'image' })]
    expect(run('misclassified', rows)).toMatchObject({ k: 1, n: 1 })
    expect(run('review.prod-recall-observed', rows)).toMatchObject({ k: 0, n: 1 })
  })

  it('revised from possible-prod to script: a false prod call, even when the hand check fell back', () => {
    const rows = [
      tc('A', { triage: 'possible-prod', finalTriage: 'script', hand: null }),
      tc('B', { triage: 'possible-prod', finalTriage: 'image', hand: 'fallback', fallbackReason: 'credentials' }),
      tc('C', { triage: 'possible-prod', finalTriage: 'possible-prod', hand: null }),
    ]
    expect(run('review.prod-precision', rows)).toMatchObject({ k: 0, n: 2, pending: 1 })
  })

  it('a conclusive hand verdict still wins over the page revision', () => {
    const rows = [tc('A', { triage: 'possible-prod', finalTriage: 'script', hand: 'product' })]
    expect(run('review.prod-precision', rows)).toMatchObject({ k: 1, n: 1 })
  })
})

describe('review.coverage', () => {
  it('counts every failed TC; hit = triaged (not "not-assessed")', () => {
    const r = run('review.coverage', [tc('A'), tc('B', { triage: 'possible-prod' }), tc('C', { triage: 'not-assessed' })])
    expect(r).toMatchObject({ state: 'ok', k: 2, n: 3, pending: 0 })
  })
  it('0 failed TCs is unavailable, never 0%', () => {
    expect(run('review.coverage', [])).toMatchObject({ state: 'unavailable', value: null })
  })
})

describe('review.prod-precision', () => {
  it('possible-prod with conclusive hand verdict; no verdict is pending; fallback is excluded', () => {
    const rows = [
      tc('A', { triage: 'possible-prod', hand: 'product' }),
      tc('B', { triage: 'possible-prod', hand: 'hand-pass' }),
      tc('C', { triage: 'possible-prod', hand: null }),
      tc('D', { triage: 'possible-prod', hand: 'fallback', fallbackReason: 'credentials' }),
      tc('E', { triage: 'script', hand: 'product' }),
    ]
    expect(run('review.prod-precision', rows)).toMatchObject({ k: 1, n: 2, pending: 1 })
  })
  it('settles an unchecked prod call by later evidence (owner 2026-11-15)', () => {
    const rows = [
      tc('A', { triage: 'possible-prod' }), fix('A', { step: 'merged', outcome: 'green' }), // script fix held → false call
      tc('B', { triage: 'possible-prod' }), fix('B', { step: 'merged', outcome: 'refailed' }), // refailed proves nothing
      tc('C', { triage: 'possible-prod' }), defect('BCIN-1', { tcs: ['C'], resolution: 'Done', mergedPrs: 1 }), // real defect naming it → product
      tc('D', { triage: 'possible-prod' }), fix('D', { step: 'merged', outcome: 'green' }, { date: '2026-10-20' }), // fix before the call → no proof
    ]
    expect(run('review.prod-precision', rows)).toMatchObject({ k: 1, n: 2, pending: 2 })
  })

  it('an owner verdict correction overrides the hand verdict and is counted as corrected', () => {
    const rows = [tc('A', { triage: 'possible-prod', hand: 'hand-pass' }, { verdictOverride: 'real', corrections: [{ id: 'c1' }] })]
    expect(run('review.prod-precision', rows)).toMatchObject({ k: 1, n: 1, corrected: 1 })
  })
})

describe('review.unchecked-prod guardrail (owner 2026-11-15)', () => {
  const at = (date) => ({ date, id: `pipeline-tc:${date}:JOB:X` })
  it('of possible-prod calls 2+ days old, the share still unsettled; younger calls are pending', () => {
    const rows = [
      tc('A', { triage: 'possible-prod' }, at('2026-11-01')),                  // old, unsettled → hit
      tc('B', { triage: 'possible-prod', hand: 'product' }, at('2026-11-01')), // old, hand-checked → miss
      tc('C', { triage: 'possible-prod' }, { ...at('2026-11-02'), verdictOverride: 'not-real', corrections: [{ id: 'c' }] }), // your answer settles it
      tc('D', { triage: 'possible-prod' }, at('2026-11-13')),                  // 1 day old → pending
      tc('E', { triage: 'script' }, at('2026-11-01')),                         // not a prod call
    ]
    expect(run('review.unchecked-prod', rows)).toMatchObject({ state: 'ok', k: 1, n: 3, pending: 1, corrected: 1 })
  })
})

describe('misclassified and review.prod-recall-observed (product issues found)', () => {
  const rows = [
    tc('P1', { triage: 'possible-prod', hand: 'product' }),        // called product correctly
    tc('F1', { triage: 'script', hand: 'product' }),               // hand flip
    tc('B1', { triage: 'script' }), fix('B1', { bounced: true }),  // Fix Bot bounce
    tc('L1', { triage: 'env' }), defect('BCIN-9', { tcs: ['L1'], resolution: 'Done', mergedPrs: 1 }), // late real defect
    tc('L2', { triage: 'script' }), defect('BCIN-8', { tcs: ['L2'], resolution: 'Will Not Fix' }),    // late defect not real
    tc('K1', { triage: 'known', hand: 'product' }),                // known issues are excluded
    tc('S1', { triage: 'script', hand: 'hand-pass' }),             // not a product issue
  ]
  it('misclassified = product issues not first triaged possible-prod ÷ product issues found', () => {
    expect(run('misclassified', rows)).toMatchObject({ state: 'ok', k: 3, n: 4 })
  })
  it('observed recall = product issues triaged possible-prod ÷ product issues found', () => {
    expect(run('review.prod-recall-observed', rows)).toMatchObject({ k: 1, n: 4 })
  })
  it('a TC the hand repro marked as a known issue is not counted as a product issue found', () => {
    const known = [tc('P1', { triage: 'possible-prod', hand: 'product' }), tc('F9', { triage: 'script', hand: 'product', known: true })]
    expect(run('misclassified', known)).toMatchObject({ k: 0, n: 1 })
  })

  it('a late defect outside 30 days after triage does not prove anything', () => {
    const late = [tc('L1', { triage: 'env' }), defect('BCIN-9', { tcs: ['L1'], resolution: 'Done', mergedPrs: 1 }, { date: '2026-12-15' })]
    expect(run('misclassified', late)).toMatchObject({ state: 'unavailable' })
  })
  it('without Jira the metric is partial, not an error, and still uses local proofs', () => {
    const noJira = { sources: allSources(...GROK_SOURCES) }
    expect(run('misclassified', rows.filter((r) => r.lane !== 'defect'), noJira)).toMatchObject({ state: 'partial', reasons: ['OPTIONAL_SOURCE_NOT_COLLECTED:jira'], k: 2, n: 3 })
  })
})

describe('hand.*', () => {
  it('hand.conclusive = product or hand-pass ÷ hand-checked', () => {
    const rows = [tc('A', { hand: 'product' }), tc('B', { hand: 'hand-pass' }), tc('C', { hand: 'fallback' }), tc('D', { hand: null })]
    expect(run('hand.conclusive', rows)).toMatchObject({ k: 2, n: 3 })
  })
  it('hand.product-precision joins the defect by Jira key or TC; open, Done and Duplicate are real; no defect is pending', () => {
    const rows = [
      tc('A', { hand: 'product', jiraKeys: ['BCIN-1'] }), defect('BCIN-1', { resolution: 'Done', mergedPrs: 1 }),
      tc('B', { hand: 'product' }), defect('BCIN-2', { tcs: ['B'], resolution: 'Duplicate' }),
      tc('C', { hand: 'product', jiraKeys: ['BCIN-3'] }), defect('BCIN-3', { resolution: null }),
      tc('D', { hand: 'product', jiraKeys: ['BCIN-4'] }), defect('BCIN-4', { resolution: 'Done' }),
      tc('E', { hand: 'product' }),
    ]
    expect(run('hand.product-precision', rows)).toMatchObject({ k: 4, n: 4, pending: 1 })
  })
  it("hand.product-precision: a Won't Fix defect is a miss; Won't Fix with evidence is pending", () => {
    const rows = [
      tc('F', { hand: 'product', jiraKeys: ['BCIN-5'] }), defect('BCIN-5', { resolution: 'Will Not Fix' }),
      tc('G', { hand: 'product', jiraKeys: ['BCIN-6'] }), defect('BCIN-6', { resolution: 'Will Not Fix', mergedPrs: 1 }),
    ]
    expect(run('hand.product-precision', rows)).toMatchObject({ k: 0, n: 1, pending: 1 })
  })
  it('hand.product-precision is an error without Jira (required source)', () => {
    expect(run('hand.product-precision', [tc('A', { hand: 'product' })], { sources: allSources(...GROK_SOURCES) })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:jira' })
  })
  it('hand.product-recall-observed = hand said product ÷ hand-checked TCs later proven product', () => {
    const rows = [
      tc('A', { hand: 'product' }),
      tc('B', { hand: 'hand-pass' }), fix('B', { bounced: true }),
      tc('C', { hand: 'hand-pass' }),
    ]
    expect(run('hand.product-recall-observed', rows)).toMatchObject({ k: 1, n: 2 })
  })
})

describe('review fixes, batch A', () => {
  const handOnly = (id, facts) => tc(id, { triage: 'unknown', inSummary: false, ...facts })

  it('CR-M1 hand-only rows are not failed TCs: excluded from review.coverage, fallback and misclassified', () => {
    const rows = [tc('A', { triage: 'script' }), handOnly('H1', { hand: 'product' }), handOnly('H2', { hand: 'fallback', fallbackReason: 'fixture' })]
    expect(run('review.coverage', rows)).toMatchObject({ k: 1, n: 1 })
    expect(run('fallback', rows)).toMatchObject({ k: 0, n: 1 })
    expect(run('misclassified', rows)).toMatchObject({ state: 'unavailable' })
  })

  it('CR-M1 hand-only rows still count for the Test Bot metrics', () => {
    const rows = [handOnly('H1', { hand: 'product' }), handOnly('H2', { hand: 'fallback', fallbackReason: 'fixture' })]
    expect(run('hand.conclusive', rows)).toMatchObject({ k: 1, n: 2 })
  })

  it('CR-M6 an owner override never turns a hand miss into a hit', () => {
    const rows = [tc('B', { hand: 'hand-pass' }, { verdictOverride: 'real', corrections: [{ id: 'c' }] })]
    expect(run('hand.product-recall-observed', rows)).toMatchObject({ k: 0, n: 1 })
  })

  it('CR-m misclassified only judges script / image / env triage; not-assessed and unknown are outside', () => {
    const rows = [tc('N', { triage: 'not-assessed', hand: 'product' }), tc('U', { triage: 'unknown', hand: 'product' }), tc('S', { triage: 'image', hand: 'product' }), tc('P', { triage: 'possible-prod', hand: 'product' })]
    expect(run('misclassified', rows)).toMatchObject({ k: 1, n: 2 })
  })

  it('CR-M5 a bounce dated before the triage does not prove that triage row', () => {
    const rows = [tc('B1', { triage: 'script' }), fix('B1', { bounced: true, bouncedAt: '2026-10-20' }, { date: '2026-10-15' })]
    expect(run('misclassified', rows)).toMatchObject({ state: 'unavailable' })
  })

  it('CR-M5 an episode that started before the triage but bounced after it does prove it', () => {
    const rows = [tc('B1', { triage: 'script' }), fix('B1', { bounced: true, bouncedAt: '2026-11-05' }, { date: '2026-10-25' })]
    expect(run('misclassified', rows)).toMatchObject({ k: 1, n: 1 })
  })

  it('CR-m the Test Bot recall population includes hand-checked TCs that fell back', () => {
    const rows = [tc('F', { hand: 'fallback', fallbackReason: 'credentials' }), fix('F', { bounced: true }), tc('A', { hand: 'product' })]
    expect(run('hand.product-recall-observed', rows)).toMatchObject({ k: 1, n: 2 })
  })
})

describe('fallback', () => {
  it('= hand fallback or not assessed ÷ failed TCs', () => {
    const rows = [tc('A', { hand: 'fallback', fallbackReason: 'fixture' }), tc('B', { triage: 'not-assessed' }), tc('C'), tc('D', { hand: 'product' })]
    expect(run('fallback', rows)).toMatchObject({ k: 2, n: 4 })
  })
})

describe('known issues and nearby hand verdicts settle prod calls (owner 2026-11-16)', () => {
  const on = (date, tcId) => ({ date, id: `pipeline-tc:${date}:JOB:${tcId}` })
  const call = (tcId, date, facts = {}, extra = {}) => tc(tcId, { triage: 'possible-prod', ...facts }, { ...on(date, tcId), ...extra })
  const hand = (tcId, date, verdict) => tc(tcId, { hand: verdict, inSummary: false }, on(date, tcId))
  const prec = (rows) => run('review.prod-precision', rows)

  it('a known product issue on the call (SKIPPED_KNOWN, or the page revised to KNOWN) is a correct call', () => {
    const rows = [call('A', '2026-11-01', { known: true }), call('B', '2026-11-01', { finalTriage: 'known' })]
    expect(prec(rows)).toMatchObject({ k: 2, n: 2, pending: 0 })
  })

  it("the call's own conclusive hand verdict and your answer still win over known", () => {
    const rows = [
      call('A', '2026-11-01', { known: true, hand: 'hand-pass' }),
      call('B', '2026-11-01', { known: true }, { verdictOverride: 'not-real', corrections: [{ id: 'c' }] }),
    ]
    expect(prec(rows)).toMatchObject({ k: 0, n: 2 })
  })

  it('a conclusive hand verdict on the same TC within 7 days, before or after, settles the call', () => {
    const rows = [
      call('A', '2026-11-08'), hand('A', '2026-11-05', 'hand-pass'), // 3 days before → false call
      call('B', '2026-11-08'), hand('B', '2026-11-15', 'product'),   // 7 days after → product
      call('C', '2026-11-08'), hand('C', '2026-11-16', 'product'),   // 8 days → still pending
      call('D', '2026-11-08'), hand('D', '2026-11-09', 'fallback'),  // not conclusive → still pending
    ]
    expect(prec(rows)).toMatchObject({ k: 1, n: 2, pending: 2 })
  })

  it('the nearest hand verdict wins; the later one breaks a tie', () => {
    const rows = [
      call('A', '2026-11-08'), hand('A', '2026-11-02', 'hand-pass'), hand('A', '2026-11-09', 'product'),
      call('B', '2026-11-08'), hand('B', '2026-11-06', 'hand-pass'), hand('B', '2026-11-10', 'product'),
    ]
    expect(prec(rows)).toMatchObject({ k: 2, n: 2 })
  })

  it('a nearby conclusive hand verdict beats a KNOWN skip, which only cites an earlier verdict', () => {
    // Real shape (TC96178_06): FAIL product 10-26, SKIPPED_KNOWN 10-27, hand PASS (script/oracle) 10-28.
    const rows = [hand('A', '2026-10-26', 'product'), call('A', '2026-10-27', { known: true }), hand('A', '2026-10-28', 'hand-pass')]
    expect(prec(rows)).toMatchObject({ k: 0, n: 1 })
  })

  it('a nearby hand verdict also clears the unchecked-prod guardrail', () => {
    const rows = [call('A', '2026-11-01'), hand('A', '2026-11-06', 'hand-pass')]
    expect(run('review.unchecked-prod', rows)).toMatchObject({ k: 0, n: 1 })
  })
})

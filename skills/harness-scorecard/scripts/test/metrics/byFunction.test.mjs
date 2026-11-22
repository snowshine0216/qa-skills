// By-function metrics (SPEC-by-function §2-4, METRICS-CATALOG "By function"). Pure.
import { describe, expect, it } from 'vitest'
import { CATALOG } from '../../lib/metrics/catalog.mjs'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { FUNCTIONS } from '../../lib/metrics/functions.mjs'
import { quantile } from '../../lib/metrics/turnaround.mjs'
import { COST_SOURCES, fixRow, run1, sessionRow } from './costFixtures.mjs'

const source = { kind: 'test', ref: 'test', hash: null, readAt: '2026-11-16T00:00:00Z' }
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null, ...extra })
const receipts = [...COST_SOURCES.keys(), 'jira'].map((sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-16T00:00:00Z', finishedAt: '2026-11-16T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const run = (id, rows) => computeOne(id, rows, { receipts, asOf: '2026-11-30' })
const timed = (session, activeMs) => ({ ...session, facts: { ...session.facts, activeMs, timeSkipReason: activeMs === null ? 'TIME_NOT_REPORTED' : null } })

describe('catalog', () => {
  it('has 123 ids: 47 Stage 1 rates and counts (14 of them the automation-review families; on-schedule removed, D4), 3 Stage 3 escape metrics, 60 per-skill cost and time ids (10 skills), 6 function totals, 6 turnarounds, 1 run duration', () => {
    expect(CATALOG).toHaveLength(123)
    expect(CATALOG.filter((e) => e.id.endsWith(':verify')).map((e) => e.id).sort()).toEqual([
      'cost.coverage:verify', 'cost.per-run:verify', 'cost.per-success:verify', 'time.active-per-run:verify', 'time.active-per-success:verify', 'tokens.per-success:verify',
    ])
  })

  it('every metric a function shows is in the catalog, and every skill key has cost ids', () => {
    const ids = new Set(CATALOG.map((e) => e.id))
    FUNCTIONS.forEach((fn) => {
      fn.metrics.forEach((id) => expect(ids.has(id)).toBe(true))
      fn.skills.forEach((key) => expect(ids.has(`cost.per-success:${key}`)).toBe(true))
    })
    expect(FUNCTIONS.map((f) => f.id)).toEqual(['automation-review', 'rtt-verify', 'new-feature-test'])
  })

  it('New feature test shows the escape metrics (SPEC-stage-3 §2)', () => {
    const nft = FUNCTIONS.find((f) => f.id === 'new-feature-test')
    expect(nft.metrics).toEqual(expect.arrayContaining(['escape.recall', 'escape.by-step', 'escape.by-code']))
    FUNCTIONS.forEach((fn) => expect(fn.metrics).not.toContain('defect.recall'))
  })
})

describe('verify.fallback', () => {
  it('= block ÷ (pass + block) = 1 − verify.decided', () => {
    const rows = ['pass', 'pass', 'pass', 'block'].map((label, i) => row('verify', `BCIN-${i}`, '2026-11-01', { label, eligible: true }))
    const fallback = run('verify.fallback', rows)
    expect(fallback).toMatchObject({ k: 1, n: 4, value: 0.25 })
    expect(fallback.value).toBe(1 - run('verify.decided', rows).value)
  })

  // SPEC-verify-labels: a failed verify is a verdict, so it is decided, not a fallback.
  it('a fail is decided, not a fallback; the two still add up to 1', () => {
    const rows = ['pass', 'pass', 'fail', 'block'].map((label, i) => row('verify', `BCIN-${i}`, '2026-11-01', { label, eligible: true }))
    expect(run('verify.decided', rows)).toMatchObject({ k: 3, n: 4, value: 0.75 })
    const fallback = run('verify.fallback', rows)
    expect(fallback).toMatchObject({ k: 1, n: 4, value: 0.25 })
    expect(fallback.value).toBe(1 - run('verify.decided', rows).value)
  })

  it('verify.precision stays pass-only: a fail is not a pass that held or reopened', () => {
    const rows = [row('verify', 'BCIN-1', '2026-10-01', { label: 'pass', reopened: false }), row('verify', 'BCIN-2', '2026-10-01', { label: 'fail', reopened: false })]
    expect(run('verify.precision', rows)).toMatchObject({ k: 1, n: 1 })
  })
})

describe('time.active-per-*:<skill> (reported active time, as the cost ratios)', () => {
  const fixes = [fixRow('T1'), fixRow('T2', { outcome: 'refailed' })]

  it('Σ active ms ÷ successes and ÷ runs over the eligible sessions', () => {
    const sessions = [timed(sessionRow('s1', [fixes[0].id], { runs: run1('qa-wdio-fix-jobs', 'a') }), 600000), timed(sessionRow('s2', [fixes[1].id], { runs: run1('qa-wdio-fix-jobs', 'b') }), 300000)]
    expect(run('time.active-per-success:fixdirect', [...fixes, ...sessions])).toMatchObject({ value: 900000, activeMs: 900000, successes: 1 })
    expect(run('time.active-per-run:fixdirect', [...fixes, ...sessions])).toMatchObject({ value: 450000, runs: 2 })
  })

  it('eligible sessions with no reported time give TIME_NOT_REPORTED, never 0', () => {
    const sessions = [timed(sessionRow('s1', [fixes[0].id], { runs: run1('qa-wdio-fix-jobs', 'a') }), null)]
    expect(run('time.active-per-run:fixdirect', [fixes[0], ...sessions])).toMatchObject({ state: 'unavailable', reason: 'TIME_NOT_REPORTED', value: null })
  })

  it('a run whose session reports no time is not covered: partial with TIME_COVERAGE, never a cost reason', () => {
    const sessions = [timed(sessionRow('s1', [fixes[0].id], { runs: run1('qa-wdio-fix-jobs', 'a') }), 600000), timed(sessionRow('s2', [fixes[1].id], { runs: run1('qa-wdio-fix-jobs', 'b') }), null)]
    const result = run('time.active-per-run:fixdirect', [...fixes, ...sessions])
    expect(result).toMatchObject({ state: 'partial', value: 600000, runs: 1, coverage: 0.5 })
    expect(result.reasons).toEqual(['TIME_COVERAGE:1/2'])
    const noCost = [timed(sessionRow('s1', [fixes[0].id], { runs: run1('qa-wdio-fix-jobs', 'a') }), 1), timed(sessionRow('s2', [fixes[1].id], { status: 'tokens-only', runs: run1('qa-wdio-fix-jobs', 'b') }), 1)]
    expect(run('time.active-per-run:fixdirect', [...fixes, ...noCost])).toMatchObject({ state: 'ok', reasons: [], coverage: 1 })
  })

  // RTT verify (SPEC-unit-details §2.3): a strategy-test session stamps a defect-verify run per defect.
  it('a defect-verify stamp pays for its verify rows (cost.per-success:verify ok)', () => {
    const verify = row('verify', 'BCIN-152', '2026-11-17', { label: 'pass', eligible: true })
    const session = sessionRow('s1', [verify.id], { costUsd: 2, runs: run1('defect-verify', 'defect-verify/BCIN-152/20261117T0200Z-claude'), date: '2026-11-17' })
    expect(run('cost.per-success:verify', [verify, session])).toMatchObject({ state: 'ok', value: 2 })
  })
})

describe('cost.total:<function> and time.active-total:<function>', () => {
  const runAuthor = timed(sessionRow('s1', [], { cls: 'shared-cross-skill', costUsd: 4, runs: [{ skill: 'qa-test-run', runDir: 'r' }, { skill: 'qa-wdio-author', runDir: 'a' }] }), 1000)
  const fixPlan = timed(sessionRow('s2', [], { cls: 'shared-cross-skill', costUsd: 6.2, runs: [{ skill: 'qa-wdio-fix-jobs', runDir: 'f' }, { skill: 'qa-test-plan', runDir: 'p' }] }), 2000)
  const fixOnly = timed(sessionRow('s3', [], { costUsd: 2, runs: run1('qa-wdio-fix-jobs', 'g') }), null)
  const unreported = timed(sessionRow('s4', [], { status: 'not-covered', runs: run1('qa-test-plan', 'q') }), null)
  const old = timed(sessionRow('s5', [], { costUsd: 9, date: '2026-11-15', runs: run1('qa-test-plan', 'o') }), 5)
  const rows = [runAuthor, fixPlan, fixOnly, unreported, old]

  it('a session of two skills of one function counts for that function (owner 2026-11-16)', () => {
    expect(run('cost.total:new-feature-test', rows)).toMatchObject({ kind: 'total', value: 4, k: 1, n: 2, state: 'partial', reasons: ['COST_COVERAGE:1/2'] })
  })

  it('a session spanning functions counts for none and is listed as shared across functions', () => {
    const automation = run('cost.total:automation-review', rows)
    expect(automation).toMatchObject({ value: 2, n: 1, sharedAcross: { sessions: 1, costUsd: 6.2 } })
    expect(run('cost.total:new-feature-test', rows).sharedAcross).toMatchObject({ sessions: 1, costUsd: 6.2 })
  })

  it('the same session still counts for neither skill\'s cost.per-success', () => {
    const plan = row('plan-scenario', 'BCIN-1:plan', '2026-11-16', { kind: 'plan', status: 'approved', key: 'BCIN-1' })
    const shared = sessionRow('s6', [plan.id], { cls: 'shared-cross-skill', runs: [{ skill: 'qa-test-plan', runDir: 'p' }, { skill: 'qa-test-run', runDir: 'r' }] })
    expect(run('cost.per-success:plan', [plan, shared])).toMatchObject({ state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS' })
    expect(run('cost.total:new-feature-test', [plan, shared])).toMatchObject({ value: 1, n: 1, state: 'ok' })
  })

  it('active time totals follow the same membership, with their own coverage', () => {
    expect(run('time.active-total:automation-review', rows)).toMatchObject({ value: null, state: 'unavailable', reason: 'TIME_NOT_REPORTED', n: 1 })
    expect(run('time.active-total:new-feature-test', rows)).toMatchObject({ value: 1000, k: 1, n: 2, reasons: ['TIME_COVERAGE:1/2'] })
  })

  // T22: the automation-review function counts the automation-review skills beside the Grok bots.
  it('automation-review lists areview and areviewhand after the Grok review and hand bots', () => {
    expect(FUNCTIONS.find((f) => f.id === 'automation-review').skills).toEqual(['review', 'hand', 'areview', 'areviewhand', 'fix', 'fixdirect'])
  })

  it('automation-review shows the run wall time after the Grok turnarounds (the headline turnaround stays first)', () => {
    expect(FUNCTIONS.find((f) => f.id === 'automation-review').turnaround).toEqual(['turnaround.hand-verdict', 'turnaround.hand-verdict:areview', 'turnaround.fix-merge:fix', 'turnaround.fix-merge:fixdirect', 'duration.per-run:areview'])
  })

  it('a session that ran both automation-review stages (or one with a Grok bot) counts for cost.total:automation-review', () => {
    const both = timed(sessionRow('s7', [], { cls: 'shared-cross-skill', costUsd: 3, runs: [{ skill: 'automation-review', runDir: 'a' }, { skill: 'automation-review-hand', runDir: 'a' }] }), 500)
    const mixed = timed(sessionRow('s8', [], { cls: 'shared-cross-skill', costUsd: 1.5, runs: [{ skill: 'automation-review', runDir: 'b' }, { skill: 'qa-wdio-fix-jobs', runDir: 'g' }] }), 700)
    expect(run('cost.total:automation-review', [...rows, both, mixed])).toMatchObject({ value: 6.5, n: 3, sharedAcross: { sessions: 1, costUsd: 6.2 } })
    expect(run('time.active-total:automation-review', [both])).toMatchObject({ value: 500, n: 1, state: 'ok' })
  })

  it('no session in the span: NO_SESSIONS', () => {
    expect(run('cost.total:rtt-verify', rows)).toMatchObject({ state: 'unavailable', reason: 'NO_SESSIONS', value: null })
  })
})

describe('turnaround.* (median days with p75 and n; both dates recorded)', () => {
  it('quantile is linear-interpolated', () => {
    expect(quantile([1, 2], 0.5)).toBe(1.5)
    expect(quantile([0, 1, 2, 3, 10], 0.75)).toBe(3)
    expect(quantile([], 0.5)).toBe(null)
  })

  it('hand verdict: review day → hand report day, summary TCs only', () => {
    const rows = [
      row('pipeline-tc', 'a', '2026-11-01', { tc: 'T1', triage: 'possible-prod', hand: 'product', handAt: '2026-11-02', inSummary: true }),
      row('pipeline-tc', 'b', '2026-11-01', { tc: 'T2', triage: 'possible-prod', hand: 'hand-pass', handAt: '2026-11-04', inSummary: true }),
      row('pipeline-tc', 'c', '2026-11-05', { tc: 'T3', triage: 'unknown', hand: 'fallback', handAt: '2026-11-05', inSummary: false }),
      row('pipeline-tc', 'd', '2026-11-01', { tc: 'T4', triage: 'script', hand: null, inSummary: true }),
    ]
    expect(run('turnaround.hand-verdict', rows)).toMatchObject({ kind: 'duration', median: 2, p75: 2.5, n: 2, value: 2, tooFew: true })
  })

  it('fix merge: first attempt → merge day, per origin', () => {
    const merged = (tc, origin, attempts, mergedAt) => ({ ...fixRow(tc, { origin }), facts: { ...fixRow(tc, { origin }).facts, attempts, mergedAt } })
    const rows = [merged('T1', 'direct', ['2026-11-01', '2026-11-03'], '2026-11-04'), merged('T2', 'grok', ['2026-11-02'], '2026-11-02'), merged('T3', 'direct', [], null)]
    expect(run('turnaround.fix-merge:fixdirect', rows)).toMatchObject({ median: 3, n: 1 })
    expect(run('turnaround.fix-merge:fix', rows)).toMatchObject({ median: 0, n: 1 })
  })

  it('verify: defect resolved → verify label, joined by key', () => {
    const rows = [
      row('defect', 'BCIN-1', '2026-10-20', { labels: [], resolutiondate: '2026-10-25T10:00:00.000-0400' }),
      row('verify', 'BCIN-1', '2026-10-28', { label: 'pass', labelAt: '2026-10-28T02:00:00.000Z', labelDateBasis: 'changelog' }),
      row('verify', 'BCIN-2', '2026-10-28', { label: 'block', labelAt: '2026-10-28T02:00:00.000Z', labelDateBasis: 'changelog' }),
    ]
    expect(run('turnaround.verify', rows)).toMatchObject({ median: 3, n: 1 })
  })

  it('a label date that fell back to the resolution date is a stand-in, not a recorded date', () => {
    const rows = [
      row('defect', 'BCIN-1', '2026-10-20', { labels: [], resolutiondate: '2026-10-25T10:00:00.000-0400' }),
      row('verify', 'BCIN-1', '2026-10-25', { label: 'pass', labelAt: '2026-10-25T10:00:00.000-0400', labelDateBasis: 'resolutiondate' }),
    ]
    expect(run('turnaround.verify', rows)).toMatchObject({ n: 0, notes: { dropped: { missingDate: 1, reversed: 0 } } })
  })

  it('a reversed or missing date is left out and counted, never estimated', () => {
    const rows = [
      row('defect', 'BCIN-1', '2026-10-20', { labels: [], resolutiondate: '2026-10-30T10:00:00.000-0400' }),
      row('verify', 'BCIN-1', '2026-10-28', { label: 'pass', labelAt: '2026-10-28T02:00:00.000Z', labelDateBasis: 'changelog' }),
      row('verify', 'BCIN-3', '2026-10-28', { label: 'pass', labelAt: '2026-10-28T02:00:00.000Z', labelDateBasis: 'changelog' }),
    ]
    expect(run('turnaround.verify', rows)).toMatchObject({ state: 'unavailable', n: 0, notes: { dropped: { reversed: 1, missingDate: 1 } } })
  })

  it('author merge: run day → merge day; nothing to measure gives unavailable', () => {
    const pr = row('author-pr', 'repo#1', '2026-11-01', { key: 'BCIN-1', merged: true, mergedAt: '2026-11-03' })
    expect(run('turnaround.author-merge', [pr])).toMatchObject({ median: 2, n: 1 })
    expect(run('turnaround.author-merge', [])).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE', median: null, n: 0 })
  })
})

describe('existing values are unchanged by the TC join', () => {
  it('defect.precision and defect.count are the same whether a defect is other or pipeline', () => {
    const defect = (workflow) => row('defect', 'BCIN-10526', '2026-11-11', { labels: ['ai-filed'], workflow, tcIds: ['BCIN-9416_12'], resolution: 'Done', mergedPrs: 1 })
    const pick = (r) => ({ value: r.value, k: r.k, n: r.n, count: r.count })
    expect(pick(run('defect.precision', [defect('pipeline')]))).toEqual(pick(run('defect.precision', [defect('other')])))
    expect(pick(run('defect.count', [defect('pipeline')]))).toEqual(pick(run('defect.count', [defect('other')])))
  })
})

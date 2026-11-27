// By-function metrics (SPEC-by-function §2-4, METRICS-CATALOG "By function"). Pure.
import { describe, expect, it } from 'vitest'
import { CATALOG } from '../../lib/metrics/catalog.mjs'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { FUNCTIONS } from '../../lib/metrics/functions.mjs'
import { quantile } from '../../lib/metrics/turnaround.mjs'
import { COST_SOURCES, fixRow, run1, sessionRow } from './costFixtures.mjs'
import { tm } from './taskMetricFixtures.mjs'

const source = { kind: 'test', ref: 'test', hash: null, readAt: '2026-11-16T00:00:00Z' }
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null, ...extra })
const receipts = [...COST_SOURCES.keys(), 'jira'].map((sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-16T00:00:00Z', finishedAt: '2026-11-16T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const run = (id, rows) => computeOne(id, rows, { receipts, asOf: '2026-11-30' })
const timed = (session, activeMs) => ({ ...session, facts: { ...session.facts, activeMs, timeSkipReason: activeMs === null ? 'TIME_NOT_REPORTED' : null } })

describe('catalog', () => {
  it('has 136 ids: 42 Stage 1 rates, counts and totals (18 of them the automation-review families, with the three task-metric ones and areview.tc-fail-frequency; on-schedule removed, D4; the Grok metrics removed, D6; 4 the qa-test-explore outcomes, X7b), 3 Stage 3 escape metrics, 54 per-skill cost and time ids (9 skills: the automation-review file stage and the two fix origins), 10 function totals (Feature delivery has none), 4 turnarounds, 1 run duration, 8 formal verification metrics, 14 Feature delivery (T3: rework.count and R1; T4: rework.time, rework.by-fixer, moss.wasted; T5: moss.close-reason; T6: regression.after-delivery, customer.by-feature; T7: attribution.checked)', () => {
    expect(CATALOG).toHaveLength(136)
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
    expect(FUNCTIONS.map((f) => f.id)).toEqual(['automation-review', 'automation-fix', 'defect-verify', 'new-feature-test', 'formal-verification', 'feature-delivery'])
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

  // Defect verify (SPEC-unit-details §2.3): a strategy-test session stamps a defect-verify run per defect.
  // SPEC D6: defect-verify is adopted, so its record pays for the verify row; a stamped session pays nothing.
  it('a defect-verify record pays for its verify rows (cost.per-success:verify ok); a session does not', () => {
    const verify = row('verify', 'BCIN-152', '2026-11-17', { label: 'pass', eligible: true })
    const session = sessionRow('s1', [verify.id], { costUsd: 2, runs: run1('defect-verify', 'defect-verify/BCIN-152/20261117T0200Z-claude'), date: '2026-11-17' })
    expect(run('cost.per-success:verify', [verify, session])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS' })
    const record = tm('BCIN-152', { skill: 'defect-verify', type: 'defect_verification', costUsd: 2, date: '2026-11-17' })
    expect(run('cost.per-success:verify', [verify, session, record])).toMatchObject({ state: 'ok', value: 2 })
  })
})

describe('cost.total:<function> and time.active-total:<function>', () => {
  const runAuthor = timed(sessionRow('s1', [], { cls: 'shared-cross-skill', costUsd: 4, runs: [{ skill: 'qa-test-run', runDir: 'r' }, { skill: 'qa-wdio-author', runDir: 'a' }] }), 1000)
  const reviewPlan = timed(sessionRow('s2', [], { cls: 'shared-cross-skill', costUsd: 6.2, runs: [{ skill: 'automation-review', runDir: 'f' }, { skill: 'qa-test-plan', runDir: 'p' }] }), 2000)
  const reviewOnly = timed(sessionRow('s3', [], { costUsd: 2, runs: run1('automation-review', 'g') }), null)
  const unreported = timed(sessionRow('s4', [], { status: 'not-covered', runs: run1('qa-test-plan', 'q') }), null)
  const old = timed(sessionRow('s5', [], { costUsd: 9, date: '2026-11-15', runs: run1('qa-test-plan', 'o') }), 5)
  const rows = [runAuthor, reviewPlan, reviewOnly, unreported, old]

  it('a session of two skills of one function counts for that function (owner 2026-11-16)', () => {
    expect(run('cost.total:new-feature-test', rows)).toMatchObject({ kind: 'total', value: 4, k: 1, n: 2, state: 'partial', reasons: ['COST_COVERAGE:1/2'] })
  })

  it('a session spanning functions counts for none and is listed as shared across functions', () => {
    expect(run('cost.total:new-feature-test', rows).sharedAcross).toMatchObject({ sessions: 1, costUsd: 6.2 })
  })

  // SPEC D6: Automation review is adopted. Its total is the sum of task-metric records, and no session is read.
  it('cost.total:automation-review sums its task-metric records and ignores every session row', () => {
    expect(run('cost.total:automation-review', rows)).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS', value: null })
    expect(run('cost.total:automation-review', [...rows, tm('a', { costUsd: 1.5 }), tm('b', { costUsd: 2 })])).toMatchObject({ value: 3.5, k: 2, n: 2, state: 'ok' })
  })

  it('the same session still counts for neither skill\'s cost.per-success', () => {
    const plan = row('plan-scenario', 'BCIN-1:plan', '2026-11-16', { kind: 'plan', status: 'approved', key: 'BCIN-1' })
    const shared = sessionRow('s6', [plan.id], { cls: 'shared-cross-skill', runs: [{ skill: 'qa-test-plan', runDir: 'p' }, { skill: 'qa-test-run', runDir: 'r' }] })
    expect(run('cost.per-success:plan', [plan, shared])).toMatchObject({ state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS' })
    expect(run('cost.total:new-feature-test', [plan, shared])).toMatchObject({ value: 1, n: 1, state: 'ok' })
  })

  it('active time totals follow the same membership, with their own coverage', () => {
    expect(run('time.active-total:automation-review', rows)).toMatchObject({ value: null, state: 'unavailable', reason: 'NO_TASK_METRICS' })
    expect(run('time.active-total:new-feature-test', rows)).toMatchObject({ value: 1000, k: 1, n: 2, reasons: ['TIME_COVERAGE:1/2'] })
  })

  // SPEC-verify-areview-cost §4.2 (D3): review metrics only; the Grok bots and the fixes leave the tab.
  it('automation-review counts the automation-review skills only, its file stage included', () => {
    expect(FUNCTIONS.find((f) => f.id === 'automation-review').skills).toEqual(['areview', 'areviewhand', 'areviewfile'])
  })

  it('automation-review shows the hand-verdict turnaround, then the run wall time', () => {
    expect(FUNCTIONS.find((f) => f.id === 'automation-review').turnaround).toEqual(['turnaround.hand-verdict:areview', 'duration.per-run:areview'])
  })

  it('time.active-total:automation-review is the review_run record\'s elapsed time', () => {
    const review = tm('run', { type: 'review_run', agentVerdict: null, attempts: [{ n: 1, kind: 'orchestrate', outcome: 'ok', model: 'm', elapsed_seconds: 500, llm_cost_usd: 1 }] })
    expect(run('time.active-total:automation-review', [review])).toMatchObject({ value: 500_000, n: 1, state: 'ok' })
  })

  // X7b: qa-test-explore writes explore_run task metrics and has no cost key; New feature test adds them to its sessions.
  const exploreRun = (key, costUsd, elapsed = 300) => tm(key, { skill: 'qa-test-explore', type: 'explore_run', runId: key, attempts: [{ n: 1, kind: 'explore', outcome: 'ok', model: 'm', elapsed_seconds: elapsed, llm_cost_usd: costUsd }] })

  it('cost.total:new-feature-test adds the qa-test-explore explore_run records to its sessions', () => {
    expect(run('cost.total:new-feature-test', [...rows, exploreRun('e1', 2.5)])).toMatchObject({ value: 6.5, k: 2, n: 3, state: 'partial', reasons: ['COST_COVERAGE:2/3'], notes: { taskRecords: 1 } })
    expect(run('cost.total:new-feature-test', [exploreRun('e1', 2.5), exploreRun('e2', null)])).toMatchObject({ value: 2.5, k: 1, n: 2, state: 'partial' })
    expect(run('time.active-total:new-feature-test', [...rows, exploreRun('e1', 2.5, 300)])).toMatchObject({ value: 301_000, n: 3 })
  })

  it('an explore record of another task type, or with no explore record, leaves the session total as it was', () => {
    expect(run('cost.total:new-feature-test', [...rows, tm('x', { skill: 'qa-test-explore', type: 'other' })])).toEqual(run('cost.total:new-feature-test', rows))
  })

  it('New feature test shows the explore outcome metrics (X7b)', () => {
    expect(FUNCTIONS.find((f) => f.id === 'new-feature-test').metrics).toEqual(expect.arrayContaining(['explore.candidates', 'explore.bombadil-only', 'explore.replay-rate', 'explore.live-minutes']))
  })

  it('no session in the span: NO_SESSIONS', () => {
    expect(run('cost.total:formal-verification', rows)).toMatchObject({ state: 'unavailable', reason: 'NO_SESSIONS', value: null })
  })
})

describe('turnaround.* (median days with p75 and n; both dates recorded)', () => {
  it('quantile is linear-interpolated', () => {
    expect(quantile([1, 2], 0.5)).toBe(1.5)
    expect(quantile([0, 1, 2, 3, 10], 0.75)).toBe(3)
    expect(quantile([], 0.5)).toBe(null)
  })

  it('fix merge: first attempt → merge day, both fix origins (the Grok Fix Bot turnaround is removed)', () => {
    const merged = (tc, origin, attempts, mergedAt) => ({ ...fixRow(tc, { origin }), facts: { ...fixRow(tc, { origin }).facts, attempts, mergedAt } })
    const rows = [merged('T1', 'direct', ['2026-11-01', '2026-11-03'], '2026-11-04'), merged('T2', 'grok', ['2026-11-02'], '2026-11-02'), merged('T3', 'direct', [], null), merged('T4', 'areview', ['2026-11-01'], '2026-11-06')]
    expect(run('turnaround.fix-merge', rows)).toMatchObject({ median: 4, n: 2 })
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

// Cost metrics (SPEC-stage-2-receipts §5, METRICS-CATALOG §3 "Cost per success").
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { CATALOG, catalogEntry } from '../../lib/metrics/catalog.mjs'
import { COST_SKILLS, RECEIPTS_SINCE } from '../../lib/metrics/costSkills.mjs'
import { sessionTokens } from '../../lib/metrics/costPopulation.mjs'
import { traceOf } from '../../lib/metrics/trace.mjs'
import { COST_SOURCES, TOKENS, covered, fixRow, grokFixRow, notCovered, pipelineRow, run1, sessionRow } from './costFixtures.mjs'

const ctx = { sources: COST_SOURCES, asOf: '2026-11-30' }
const run = (id, rows, extra = {}) => METRIC_FUNCTIONS[id](rows, { ...ctx, ...extra })
const S = (sid) => `session-usage:claude:${sid}`

describe('cost metric ids: one id per (metric, skill), `<metric>:<skill>`', () => {
  it('RECEIPTS_SINCE is the day the stamps shipped', () => {
    expect(RECEIPTS_SINCE).toBe('2026-11-16')
  })

  it('registers six cost and time metrics for each of the ten skills (spec §5.1, RTT verify, automation-review T21), with the success metric it reuses', () => {
    expect(COST_SKILLS.map((s) => [s.key, s.success])).toEqual([
      ['fix', 'fix.success'], ['fixdirect', 'fixdirect.success'], ['plan', 'plan.approved'], ['author', 'author.merged'],
      ['run', 'run.detection.precision'], ['review', 'review.coverage'], ['hand', 'hand.conclusive'], ['verify', 'verify.decided'],
      ['areview', 'areview.coverage'], ['areviewhand', 'areviewhand.conclusive'],
    ])
    expect(COST_SKILLS.slice(-2).map((s) => s.runSkill)).toEqual(['automation-review', 'automation-review-hand'])
    const ids = CATALOG.filter((e) => e.id.includes(':') && !e.id.startsWith('cost.total') && !e.id.startsWith('time.active-total') && !e.id.startsWith('turnaround') && !e.id.startsWith('duration.')).map((e) => e.id)
    expect(ids).toHaveLength(60)
    expect(ids).toContain('cost.per-success:fixdirect')
    expect(ids).toContain('tokens.per-success:hand')
  })

  it('cost.coverage is a rate; the other three are ratios of sums; all need the usage source and the success sources', () => {
    expect(catalogEntry('cost.coverage:plan')).toMatchObject({ kind: 'rate', better: 'higher', stage: 2, requiredSources: ['qa-test-plan', 'usage'] })
    expect(catalogEntry('cost.per-success:fixdirect')).toMatchObject({ kind: 'ratio', better: 'lower', requiredSources: ['qa-wdio-fix-jobs', 'github', 'usage'] })
    expect(catalogEntry('cost.per-run:fixdirect').dims).toContain('model')
  })
})

describe('sessionTokens: the four disjoint categories summed; any null category = unknown', () => {
  it('sums input, output, cache read and cache creation', () => {
    expect(sessionTokens({ tokens: TOKENS(10, 20, 30, 40) })).toBe(100)
  })
  it('a null category or no tokens makes the session unknown, never zero', () => {
    expect(sessionTokens({ tokens: TOKENS(10, 20, null, 40) })).toBeNull()
    expect(sessionTokens({ tokens: null })).toBeNull()
  })
})

describe('cost.coverage', () => {
  const rows = [
    fixRow('A', { usage: covered([S('s1')]) }),
    fixRow('B', { outcome: 'refailed', usage: notCovered([S('s2')], true) }),
    fixRow('C', { outcome: 'abandoned' }),
    fixRow('P', { outcome: 'open', usage: covered([S('s3')]) }),
    fixRow('OLD', { date: '2026-11-15', usage: covered([S('s0')]) }),
    sessionRow('s1', [fixRow('A').id]), sessionRow('s2', [fixRow('B', { outcome: 'refailed' }).id], { status: 'tokens-only' }),
    sessionRow('s3', [fixRow('P', { outcome: 'open' }).id]), sessionRow('s0', [fixRow('OLD', { date: '2026-11-15' }).id]),
  ]

  it('covered ÷ settled runs since RECEIPTS_SINCE, with a Wilson CI; pending is a separate count; older runs are beforeReceipts', () => {
    const result = run('cost.coverage:fixdirect', rows)
    expect(result).toMatchObject({ state: 'ok', k: 1, n: 3, pending: 1, notes: { beforeReceipts: 1, receiptsSince: '2026-11-16', successMetric: 'fixdirect.success' } })
    expect(result.value).toBeCloseTo(1 / 3)
    expect(result.ci).not.toBeNull()
  })

  it('without the usage source it is an error, never 0%', () => {
    const noUsage = new Map([...COST_SOURCES].filter(([id]) => id !== 'usage'))
    expect(run('cost.coverage:fixdirect', rows, { sources: noUsage })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:usage', value: null })
  })
})

describe('cost.per-success / cost.per-run: spend per session, never per row', () => {
  const five = ['A', 'B', 'C', 'D', 'E'].map((tc, i) => fixRow(tc, { outcome: i < 2 ? 'green' : 'refailed', usage: covered([S('s1')]) }))
  const shared = sessionRow('s1', five.map((r) => r.id), { costUsd: 10, runs: run1('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/run-a') })

  it('a session paying for a 5-row run is counted once: 10 USD, 2 successes, 1 run (one stamped run folder)', () => {
    expect(run('cost.per-success:fixdirect', [...five, shared])).toMatchObject({
      state: 'ok', kind: 'ratio', value: 5, spendUsd: 10, successes: 2, runs: 1, sessions: 1, coverage: 1, ci: null, k: null, n: null, unitCount: 5,
    })
    expect(run('cost.per-run:fixdirect', [...five, shared])).toMatchObject({ state: 'ok', value: 10, spendUsd: 10, runs: 1 })
  })

  it('a session with any pending row is left out with all its rows', () => {
    const rows = [
      fixRow('A', { usage: covered([S('s1')]) }), fixRow('P', { outcome: 'open', usage: covered([S('s1')]) }),
      fixRow('C', { usage: covered([S('s2')]) }),
      sessionRow('s1', [fixRow('A').id, fixRow('P').id], { cls: 'shared-skill', costUsd: 100 }), sessionRow('s2', [fixRow('C').id], { costUsd: 3 }),
    ]
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ value: 3, spendUsd: 3, successes: 1, runs: 1, sessions: 1, notes: { sessionsLeftOut: { pending: 1 } } })
  })

  it('a session with a row before RECEIPTS_SINCE is left out', () => {
    const old = fixRow('OLD', { date: '2026-11-15', usage: covered([S('s1')]) })
    const rows = [old, fixRow('A', { usage: covered([S('s1')]) }), sessionRow('s1', [old.id, fixRow('A').id], { cls: 'shared-skill' })]
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS', value: null, notes: { sessionsLeftOut: { beforeReceipts: 1 } } })
  })

  it('a shared-cross-skill session is never spend; its count and USD are in the notes', () => {
    const rows = [fixRow('A', { usage: notCovered([S('x')]) }), fixRow('B', { usage: covered([S('s2')]) }),
      sessionRow('x', [fixRow('A').id, 'author-pr:BCIN-1:r1'], { cls: 'shared-cross-skill', costUsd: 9 }), sessionRow('s2', [fixRow('B').id], { costUsd: 2 })]
    const result = run('cost.per-success:fixdirect', rows)
    expect(result).toMatchObject({ state: 'partial', value: 2, spendUsd: 2, coverage: 0.5, notes: { sharedCrossSkill: { sessions: 1, costUsd: 9, sessionIds: [S('x')] } } })
    expect(result.reasons).toContain('COST_COVERAGE:1/2')
  })

  it('a reported session on a run that another session left unreported is not spend (the run is not covered)', () => {
    const a = fixRow('A', { usage: notCovered([S('s1'), S('s2')], true) })
    const rows = [a, sessionRow('s1', [a.id], { costUsd: 5 }), sessionRow('s2', [a.id], { status: 'tokens-only', runtime: 'claude' })]
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS', notes: { sessionsLeftOut: { incomplete: 1, notReported: 1 } } })
  })

  it('zero successes among eligible sessions is unavailable, never 0 or a division by zero; cost per run still has a value', () => {
    const rows = [fixRow('A', { outcome: 'refailed', usage: covered([S('s1')]) }), sessionRow('s1', [fixRow('A').id], { costUsd: 4 })]
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ state: 'unavailable', reason: 'NO_COVERED_SUCCESS', value: null, spendUsd: 4, successes: 0 })
    expect(run('cost.per-run:fixdirect', rows)).toMatchObject({ state: 'ok', value: 4 })
  })

  it('no sessions at all: unavailable', () => {
    expect(run('cost.per-run:fixdirect', [fixRow('A')])).toMatchObject({ state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS', value: null })
  })

  it('pending units are left out of the success count and the coverage', () => {
    const rows = [fixRow('P', { outcome: 'pending-window', usage: covered([S('s1')]) }), fixRow('A', { usage: covered([S('s2')]) }),
      sessionRow('s1', [fixRow('P').id], { costUsd: 50 }), sessionRow('s2', [fixRow('A').id], { costUsd: 1 })]
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ state: 'ok', value: 1, coverage: 1, settled: 1 })
  })
})

describe('spend belongs to the skill whose run the session stamped (§4.3)', () => {
  const withRuns = (session, skill) => ({ ...session, facts: { ...session.facts, runs: [{ skill, runDir: 'x' }] } })
  const rows = [fixRow('A', { usage: covered([S('s1')]) }), fixRow('B', { usage: covered([S('s2')]) })]

  it('a session stamped by another skill (e.g. a Review Bot day touching the same rows) is never this skill\'s spend', () => {
    const own = withRuns(sessionRow('s1', [fixRow('A').id], { costUsd: 3 }), 'qa-wdio-fix-jobs')
    const other = withRuns(sessionRow('s2', [fixRow('B').id], { costUsd: 50 }), 'grok-fix-bot')
    expect(run('cost.per-success:fixdirect', [...rows, own, other])).toMatchObject({ spendUsd: 3, sessions: 1, notes: { sessionsLeftOut: { otherSkill: 1 } } })
  })
})

describe('tokens.per-success', () => {
  it('counts reported and tokens-only (Codex) sessions; never adds tokens to USD', () => {
    const a = fixRow('A', { usage: covered([S('s1')]) })
    const b = fixRow('B', { usage: notCovered(['session-usage:codex:c1'], true) })
    const rows = [a, b, sessionRow('s1', [a.id], { costUsd: 2, tokens: TOKENS(100, 100, 100, 100) }),
      sessionRow('c1', [b.id], { status: 'tokens-only', runtime: 'codex', model: 'gpt-5.6-sol', tokens: TOKENS(200, 200, 200, 0) })]
    expect(run('tokens.per-success:fixdirect', rows)).toMatchObject({ state: 'partial', value: 500, tokens: 1000, successes: 2, runs: 2, sessions: 2, coverage: 0.5 })
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ value: 2, spendUsd: 2, sessions: 1 })
  })

  it('a session with a null token category is left out of tokens', () => {
    const a = fixRow('A', { usage: covered([S('s1')]) })
    const rows = [a, sessionRow('s1', [a.id], { tokens: TOKENS(1, 1, null, 1) })]
    expect(run('tokens.per-success:fixdirect', rows)).toMatchObject({ state: 'unavailable', value: null })
    expect(run('cost.per-success:fixdirect', rows)).toMatchObject({ state: 'ok', value: 1 })
  })
})

describe('success comes from the success metric itself', () => {
  const plan = (id, facts) => ({ ...fixRow(id), id: `plan-scenario:BCIN-2:${id}`, lane: 'plan-scenario', facts })

  it('plan.approved: scenario rows under the same run are not runs; only the plan row counts', () => {
    const p = plan('plan', { kind: 'plan', status: 'approved', usage: covered([S('s1')]) })
    const sc = plan('sc1', { kind: 'scenario', inDraft: true, usage: covered([S('s1')]) })
    const rows = [p, sc, sessionRow('s1', [p.id, sc.id], { costUsd: 6 })]
    expect(run('cost.per-success:plan', rows)).toMatchObject({ state: 'ok', value: 6, successes: 1, runs: 1 })
  })

  it('run.detection: a confirmed finding (real or duplicate) is the success', () => {
    const f = (id, verdict) => ({ ...fixRow(id), id: `run-finding:BCIN-3:${id}`, lane: 'run-finding', facts: { kind: 'finding', verdict, usage: covered([S('s1')]) } })
    const rows = [f('1', 'real'), f('2', 'duplicate'), f('3', 'false-alarm'), sessionRow('s1', ['run-finding:BCIN-3:1', 'run-finding:BCIN-3:2', 'run-finding:BCIN-3:3'], { costUsd: 9 })]
    expect(run('cost.per-success:run', rows)).toMatchObject({ value: 4.5, successes: 2, runs: 1, unitCount: 3 })
  })
})

// Grok bots, hand-computed (rows shaped like settle leaves them; spec §4.4).
describe('Grok bot cost per success: computed values', () => {
  const day = '20261117-afternoon'
  const G = (sid) => `session-usage:grok:${sid}`
  const grokSession = (sid, rowIds, skill, runDir, extra = {}) => sessionRow(sid, rowIds, { runtime: 'grok', model: 'grok-4.5', runs: run1(skill, runDir), date: '2026-11-17', ...extra })

  it('review: 2 sessions (2.40 + 1.20 USD, two days) over 4 summary TCs, 3 triaged → 3.60 ÷ 3 = 1.20; per run 1.80', () => {
    const d1 = ['TC1_01', 'TC2_01', 'TC3_01'].map((tc, i) => pipelineRow(tc, { triage: i === 2 ? 'not-assessed' : 'script', usage: covered([G('r1')]) }))
    const d2 = pipelineRow('TC4_01', { date: '2026-11-18', triage: 'possible-prod', usage: covered([G('r2')]) })
    const handOnly = pipelineRow('TC5_01', { inSummary: false, hand: 'product', usage: covered([G('r1')]) })
    const rows = [...d1, d2, handOnly,
      grokSession('r1', [...d1.map((r) => r.id), handOnly.id], 'grok-review-bot', day, { costUsd: 2.4 }),
      grokSession('r2', [d2.id], 'grok-review-bot', '20261118-afternoon', { costUsd: 1.2, date: '2026-11-18' })]
    const review = run('cost.per-success:review', rows)
    expect(review.value).toBeCloseTo(1.2)
    expect(review.spendUsd).toBeCloseTo(3.6)
    expect(review).toMatchObject({ state: 'ok', successes: 3, runs: 2, sessions: 2, coverage: 1 })
    expect(run('cost.per-run:review', rows).value).toBeCloseTo(1.8)
    expect(run('cost.coverage:review', rows)).toMatchObject({ k: 4, n: 4 })
  })

  it('hand: one Test Bot session (5.00 USD) over 4 hand verdicts, 2 conclusive → 2.50; tokens 4000 ÷ 2 = 2000', () => {
    const hands = ['product', 'hand-pass', 'inconclusive', 'fallback'].map((hand, i) => pipelineRow(`TC${i}_01`, { hand, usage: covered([G('t1')]) }))
    const notHand = pipelineRow('TC9_01', { hand: null })
    const rows = [...hands, notHand, grokSession('t1', hands.map((r) => r.id), 'grok-test-bot', day, { costUsd: 5, tokens: TOKENS(1000, 500, 2000, 500) })]
    expect(run('cost.per-success:hand', rows)).toMatchObject({ state: 'ok', value: 2.5, spendUsd: 5, successes: 2, runs: 1, sessions: 1, coverage: 1 })
    expect(run('tokens.per-success:hand', rows)).toMatchObject({ state: 'ok', value: 2000, tokens: 4000, successes: 2 })
    expect(run('cost.per-run:hand', rows)).toMatchObject({ value: 5, runs: 1 })
  })

  it('fix: Fix Bot sessions 3.00 (green + refailed) and 1.50 (green); a bounced fix is not a unit → 4.50 ÷ 2 = 2.25; per run 2.25', () => {
    const green = grokFixRow('TC1', { usage: covered([G('f1')]) })
    const refailed = grokFixRow('TC2', { outcome: 'refailed', usage: covered([G('f1')]) })
    const bounced = { ...grokFixRow('TC3', { usage: covered([G('f1')]) }), facts: { ...grokFixRow('TC3').facts, bounced: true } }
    const green2 = grokFixRow('TC4', { date: '2026-11-18', usage: covered([G('f2')]) })
    const rows = [green, refailed, bounced, green2,
      grokSession('f1', [green.id, refailed.id, bounced.id], 'grok-fix-bot', '20261117-fix', { costUsd: 3 }),
      grokSession('f2', [green2.id], 'grok-fix-bot', '20261118-fix', { costUsd: 1.5, date: '2026-11-18' })]
    expect(run('cost.per-success:fix', rows)).toMatchObject({ state: 'ok', value: 2.25, spendUsd: 4.5, successes: 2, runs: 2, sessions: 2, coverage: 1 })
    expect(run('cost.per-run:fix', rows)).toMatchObject({ value: 2.25, runs: 2 })
    expect(run('cost.coverage:fix', rows)).toMatchObject({ k: 3, n: 3 })
  })
})

describe('trace: every cost number drills down to its sessions and run rows', () => {
  it('lists the counted sessions with their cache-file refs, and the run rows as hits and misses', () => {
    const a = fixRow('A', { usage: covered([S('s1')]) })
    const b = fixRow('B', { outcome: 'refailed', usage: covered([S('s1')]) })
    const rows = [a, b, sessionRow('s1', [a.id, b.id], { cls: 'shared-skill', costUsd: 7 })]
    const trace = traceOf(run('cost.per-success:fixdirect', rows, { includeUnits: true }))
    expect(trace.hits.map((t) => t.rowId)).toEqual([a.id])
    expect(trace.misses.map((t) => t.rowId)).toEqual([b.id])
    expect(trace.sessions).toEqual([{
      rowId: S('s1'), status: 'reported', costUsd: 7, tokens: 4, attribution: 'shared-skill', runRowIds: [a.id, b.id],
      source: expect.objectContaining({ ref: 'harness-scorecard/cache/usage/claude-s1.json' }),
    }])
  })

  it('without includeUnits there are no units or sessions on the result', () => {
    const a = fixRow('A', { usage: covered([S('s1')]) })
    const result = run('cost.per-success:fixdirect', [a, sessionRow('s1', [a.id])])
    expect(result.units).toBeUndefined()
    expect(result.sessionUnits).toBeUndefined()
  })
})

// automation-review (SPEC-scorecard-areview §4 cost, T21): rows shaped as settle leaves them.
describe('automation-review cost per success: computed values', () => {
  const arCtx = { sources: new Map([...COST_SOURCES, ...['areview-summary', 'areview-hand', 'areview-outcomes'].map((id) => [id, { status: 'ok' }])]) }
  const arRow = (tc, facts = {}) => ({
    ...pipelineRow(tc), id: `pipeline-tc:areview:afternoon:2026-11-17:JOB_A:${tc}`,
    source: { kind: 'areview-case', ref: `output/automation-review/afternoon/2026-11-17/cases/${tc}.json#c1`, hash: null, readAt: '2026-11-17T00:00:00Z' },
    facts: { tc, origin: 'areview', runId: 'afternoon:2026-11-17', triage: 'script', hand: null, inSummary: true, ...facts },
  })
  const RUN_DIR = 'automation-review/afternoon/2026-11-17'

  it('areview: one review session (3.00 USD) over 3 summary calls, 2 assessed → 1.50 per success, 3.00 per run, full coverage', () => {
    const calls = [arRow('TC1_01', { usage: covered([S('a1')]) }), arRow('TC2_01', { usage: covered([S('a1')]) }), arRow('TC3_01', { triage: 'not-assessed', usage: covered([S('a1')]) })]
    const rows = [...calls, sessionRow('a1', calls.map((r) => r.id), { costUsd: 3, runs: run1('automation-review', RUN_DIR), date: '2026-11-17' })]
    expect(run('cost.per-success:areview', rows, arCtx)).toMatchObject({ state: 'ok', value: 1.5, spendUsd: 3, successes: 2, runs: 1, sessions: 1, coverage: 1 })
    expect(run('cost.per-run:areview', rows, arCtx)).toMatchObject({ value: 3, runs: 1 })
    expect(run('cost.coverage:areview', rows, arCtx)).toMatchObject({ k: 3, n: 3 })
  })

  it('areviewhand: one hand session (4.00 USD) over 2 executor verdicts, 1 conclusive → 4.00; a person-only verdict is no unit', () => {
    const checked = [arRow('TC1_01', { hand: 'hand-pass', handBy: 'hand-check', usage: covered([S('h1')]) }), arRow('TC2_01', { hand: 'fallback', handBy: 'hand-check', usage: covered([S('h1')]) })]
    const personOnly = arRow('TC3_01', { hand: 'product', handBy: 'person', executorHand: null })
    const rows = [...checked, personOnly, sessionRow('h1', checked.map((r) => r.id), { costUsd: 4, runs: run1('automation-review-hand', RUN_DIR), date: '2026-11-17' })]
    expect(run('cost.per-success:areviewhand', rows, arCtx)).toMatchObject({ state: 'ok', value: 4, successes: 1, runs: 1, sessions: 1 })
    expect(run('cost.coverage:areviewhand', rows, arCtx)).toMatchObject({ k: 2, n: 2 })
  })

  it('a session that stamped both stages is shared-cross-skill: never spend for either, listed in the notes', () => {
    const calls = [arRow('TC1_01', { hand: 'hand-pass', handBy: 'hand-check', usage: notCovered([S('b1')]) })]
    const both = sessionRow('b1', calls.map((r) => r.id), { cls: 'shared-cross-skill', costUsd: 7, runs: [{ skill: 'automation-review', runDir: RUN_DIR }, { skill: 'automation-review-hand', runDir: RUN_DIR }], date: '2026-11-17' })
    const out = run('cost.per-success:areview', [...calls, both], arCtx)
    expect(out).toMatchObject({ state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS', notes: { sharedCrossSkill: { sessions: 1, costUsd: 7 } } })
  })

  it('catalog: the cost ids need the success metric\'s sources plus usage', () => {
    expect(catalogEntry('cost.coverage:areview')).toMatchObject({ kind: 'rate', stage: 2, requiredSources: ['areview-summary', 'usage'] })
    expect(catalogEntry('cost.per-success:areviewhand')).toMatchObject({ kind: 'ratio', requiredSources: ['areview-hand', 'usage'] })
  })
})

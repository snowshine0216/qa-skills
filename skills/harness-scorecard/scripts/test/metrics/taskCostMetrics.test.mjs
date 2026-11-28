// Time and tokens of a skill key from record steps (T43B, owner decisions 1 and 3 of 2026-11-27). Pure.
// AI time = Σ steps[].ai_seconds and tokens = Σ steps[].tokens of a record share that pays every attempt of its
// record and has at least one finite value; otherwise unknown: it lowers TIME_COVERAGE / TOKEN_COVERAGE and adds
// nothing. The elapsed (wall) time stays on the result as wallMs.
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { TASK_SOURCES, taskShares } from '../../lib/metrics/taskCost.mjs'
import { COST_SOURCES, fixRow } from './costFixtures.mjs'
import { attempt, step, tm } from './taskMetricFixtures.mjs'

const ctx = { sources: new Map([...COST_SOURCES, ...['areview-summary', 'areview-hand'].map((id) => [id, { status: 'ok' }])]), asOf: '2026-11-30' }
const run = (id, rows) => METRIC_FUNCTIONS[id](rows, ctx)
const fixes = [fixRow('T1'), fixRow('T2'), fixRow('T3', { outcome: 'refailed' })]
const fixRecord = (runId, { seconds = 600, usd = 1, steps } = {}) => tm(`wdio_fix:${runId}`, {
  skill: 'qa-wdio-fix-jobs', type: 'wdio_fix_run', runId, agentVerdict: null, date: '2026-11-16', attempts: [attempt(1, 'session', usd, seconds)], ...(steps ? { steps } : {}),
})

describe('time.active-per-*: AI time from step ai_seconds, wall time as wallMs', () => {
  const a = fixRecord('a', { seconds: 600, steps: [step('work', { ai: 100 }), step('publish', { ai: 20 }), step('(between steps)', { ai: null })] })
  const b = fixRecord('b', { seconds: 300, steps: [step('work', { ai: 60 })] })

  it('Σ step ai_seconds in ms ÷ runs and ÷ successes; the elapsed sum is wallMs', () => {
    expect(run('time.active-per-run:fixdirect', [...fixes, a, b])).toMatchObject({ state: 'ok', value: 90_000, activeMs: 180_000, wallMs: 900_000, runs: 2, reasons: [] })
    expect(run('time.active-per-success:fixdirect', [...fixes, a, b])).toMatchObject({ state: 'ok', value: 90_000, activeMs: 180_000, wallMs: 900_000, successes: 2 })
  })

  it('a record with no step AI time lowers TIME_COVERAGE and adds nothing, never 0; its elapsed still counts as wall', () => {
    const noSteps = fixRecord('c', { seconds: 100 })
    const result = run('time.active-per-run:fixdirect', [...fixes, a, noSteps])
    expect(result).toMatchObject({ state: 'partial', activeMs: 120_000, value: 60_000, wallMs: 700_000, runs: 2, coverage: 0.5 })
    expect(result.reasons).toEqual(['TIME_COVERAGE:1/2'])
  })

  it('no record with step AI time: unavailable TIME_NOT_REPORTED, never 0, and the wall time is still there', () => {
    const unknown = fixRecord('c', { seconds: 100, steps: [step('(not recorded)', { ai: null, tokens: 5 })] })
    expect(run('time.active-per-run:fixdirect', [...fixes, unknown])).toMatchObject({ state: 'unavailable', reason: 'TIME_NOT_REPORTED', value: null, wallMs: 100_000, runs: 1 })
  })

  it('an unknown cost is not an unknown time: no cost reason on a time metric', () => {
    const unpriced = fixRecord('b', { seconds: 300, usd: null, steps: [step('work', { ai: 60 })] })
    expect(run('time.active-per-run:fixdirect', [...fixes, a, unpriced])).toMatchObject({ state: 'ok', reasons: [] })
  })

  it('a share of only some attempts of its record (the hand check of a judged record) has unknown AI time; a whole share has its steps', () => {
    const mixed = tm('t1', { attempts: [attempt(1, 'judge', 1, 10), attempt(2, 'hand', 2, 30)], steps: [step('hand', { ai: 25, tokens: 9 })] })
    const handOnly = tm('t2', { attempts: [attempt(1, 'hand', 2, 40)], steps: [step('hand', { ai: 15, tokens: 4 })] })
    const result = run('time.active-per-run:areviewhand', [mixed, handOnly])
    expect(result).toMatchObject({ state: 'partial', activeMs: 15_000, wallMs: 70_000, reasons: ['TIME_COVERAGE:1/2'] })
  })

  it('attributes each named Codex step to its stage when the record has a step for each attempt', () => {
    const record = tm('codex', {
      attempts: [attempt(1, 'judge', 1, 10), attempt(2, 'hand', 2, 30)],
      steps: [step('judge', { ai: 8, tokens: 300, usd: 1 }), step('hand', { ai: 25, tokens: 900, usd: 2 })],
    })
    const [review] = taskShares(TASK_SOURCES.areview, [record])
    const [hand] = taskShares(TASK_SOURCES.areviewhand, [record])
    expect(review).toMatchObject({ aiSeconds: 8, tokens: 300, costUsd: 1 })
    expect(hand).toMatchObject({ aiSeconds: 25, tokens: 900, costUsd: 2 })
    expect(run('time.active-per-run:areviewhand', [record])).toMatchObject({ activeMs: 25_000, wallMs: 30_000, coverage: 1 })
  })

  it('uses only the review attempt wall time for the analyze stage of a mixed run', () => {
    const record = tm('codex-run', {
      type: 'review_run',
      attempts: [attempt(1, 'review', 1, 10), attempt(2, 'hand-stage', 2, 30), attempt(3, 'file', 1, 20)],
    })
    expect(taskShares(TASK_SOURCES.areview, [record])[0].elapsedSeconds).toBe(10)
  })
})

describe('tokens.per-success: Σ step tokens ÷ successes', () => {
  it('known tokens ÷ successes; a record with no step tokens lowers TOKEN_COVERAGE and adds nothing', () => {
    const a = fixRecord('a', { steps: [step('work', { tokens: 6000 }), step('publish', { tokens: null })] })
    const b = fixRecord('b', { steps: [step('(not recorded)', { tokens: null })] })
    const result = run('tokens.per-success:fixdirect', [...fixes, a, b])
    expect(result).toMatchObject({ state: 'partial', value: 3000, tokens: 6000, successes: 2, runs: 2, coverage: 0.5 })
    expect(result.reasons).toEqual(['TOKEN_COVERAGE:1/2'])
  })

  it('a record whose steps say 0 tokens counts 0 (a link record of a shared session), not unknown', () => {
    const link = fixRecord('a', { usd: 0, steps: [step('(not recorded)', { tokens: 0 })] })
    const shared = tm('shared_session:claude:s1', { skill: 'qa-wdio-fix-jobs', type: 'shared_session', runId: 'a', agentVerdict: null, date: '2026-11-16', attempts: [attempt(1, 'shared', 4, 0)], steps: [step('(not recorded)', { tokens: 8000 })] })
    expect(run('tokens.per-success:fixdirect', [...fixes, link, shared])).toMatchObject({ state: 'ok', value: 4000, tokens: 8000, reasons: [] })
  })

  it('no record with step tokens: TOKENS_NOT_REPORTED, never a number', () => {
    expect(run('tokens.per-success:fixdirect', [...fixes, fixRecord('a')])).toMatchObject({ state: 'unavailable', reason: 'TOKENS_NOT_REPORTED', value: null })
  })

  it('a key with no success metric stays NO_SUCCESS_METRIC', () => {
    const file = tm('f1', { attempts: [attempt(1, 'file', 0.4, 20)], steps: [step('file', { tokens: 100 })] })
    expect(run('tokens.per-success:areviewfile', [file])).toMatchObject({ state: 'unavailable', reason: 'NO_SUCCESS_METRIC', value: null })
  })
})

describe('the cost ratios are unchanged by steps', () => {
  it('cost.per-run reads attempts, never steps, and carries no time or token reason', () => {
    const a = fixRecord('a', { usd: 3, steps: [step('work', { ai: null, tokens: null, usd: 3 })] })
    expect(run('cost.per-run:fixdirect', [...fixes, a])).toMatchObject({ state: 'ok', value: 3, spendUsd: 3, reasons: [] })
  })
})

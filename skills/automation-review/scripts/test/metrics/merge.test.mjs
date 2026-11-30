import { describe, expect, it } from 'vitest'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { ownerExample } from '../../../../../lib/task-metrics/tests/fixtures.mjs'
import { carryOver, mergeRecord } from '../../lib/metrics/merge.mjs'
import { reviewRunRecord } from '../../lib/metrics/build.mjs'
import { attemptOf } from '../../lib/metrics/common.mjs'
import { applySession } from '../../lib/metrics/sessionAttempt.mjs'
import { sessionJsonCost } from '../../lib/metrics/sessionJson.mjs'
import { CASES, ROUND, RUN_ID } from './fixtures.mjs'
import { sessionJson } from './sessionFixtures.mjs'

const base = () => ({ ...ownerExample(), evidence: [] })
const hand = { kind: 'hand', started_at: '2026-11-26T14:00:00+08:00', ended_at: '2026-11-26T14:20:00+08:00', outcome: 'PASS', model: 'claude-sonnet-5-5', elapsed_seconds: 1200, llm_cost_usd: 0.4 }
const step = (attempt, tokens = 10) => ({
  name: attempt.kind, group: 'agent', llm_cost_usd: attempt.llm_cost_usd, tokens,
  ai_seconds: null, wall_seconds: attempt.elapsed_seconds, machine_seconds: null,
})

describe('mergeRecord', () => {
  it('returns the fresh record when none is stored', () => {
    expect(mergeRecord(null, base())).toEqual(base())
  })

  it('appends only new attempts, never rewrites earlier ones, keeps totals consistent', () => {
    const fresh = { ...base(), attempts: [...base().attempts, { ...hand, n: 3 }] }
    const merged = mergeRecord(base(), fresh)
    expect(merged.attempts.slice(0, 2)).toEqual(base().attempts)
    expect(merged.attempts).toHaveLength(3)
    expect(merged.llm_cost_usd).toBeCloseTo(1.22)
    expect(validateTaskMetrics(merged)).toEqual([])
  })

  it('fills a stored attempt that recorded model none with the fresh model and effort, keeping its cost and time', () => {
    const review = { kind: 'review', started_at: '2026-11-28T08:10:17Z', ended_at: '2026-11-28T08:10:20Z', outcome: 'handed-off', model: 'none', elapsed_seconds: 3, llm_cost_usd: 0, thinking_effort: 'high' }
    const stored = { ...base(), attempts: [{ ...review, n: 1 }], steps: [{ ...step(review, 0), model: 'none', effort: 'high' }], attempt: 1, llm_cost_usd: 0, elapsed_seconds: 3, model: 'none' }
    const freshAttempt = { ...review, model: 'gpt-6.2-sol', llm_cost_usd: 0.5 }
    const fresh = { ...stored, attempts: [{ ...freshAttempt, n: 1 }], steps: [{ ...step(freshAttempt, 0), model: 'gpt-6.2-sol', effort: 'high' }], model: 'gpt-6.2-sol' }
    const merged = mergeRecord(stored, fresh)
    expect(merged.attempts[0]).toMatchObject({ model: 'gpt-6.2-sol', thinking_effort: 'high', llm_cost_usd: 0, elapsed_seconds: 3 })
    expect(merged.steps[0]).toMatchObject({ model: 'gpt-6.2-sol', effort: 'high' })
    expect(merged.model).toBe('gpt-6.2-sol')
    expect(validateTaskMetrics(merged)).toEqual([])
  })

  it('never replaces a stored model that names one', () => {
    const fresh = { ...base(), attempts: base().attempts.map((a) => ({ ...a, model: 'other-model' })) }
    expect(mergeRecord(base(), fresh).attempts.map((a) => a.model)).toEqual(base().attempts.map((a) => a.model))
  })

  it('keeps the first call and a settled evaluation when the new write sees no settling event', () => {
    const settled = { ...base(), reference_verdict: 'SCRIPT', evaluation: { outcome_correct: true, evidence_sufficient: true, failure_category: 'IMAGE' } }
    const merged = mergeRecord(settled, { ...base(), agent_verdict: 'SCRIPT' })
    expect(merged).toMatchObject({ agent_verdict: 'IMAGE', reference_verdict: 'SCRIPT' })
    expect(merged.evaluation.outcome_correct).toBe(true)
  })

  it('enriches an unavailable placeholder attempt when a later Codex transcript supplies identity and tokens', () => {
    const placeholder = { ...hand, kind: 'judge', model: 'none', llm_cost_usd: null, n: 1 }
    const measured = { ...placeholder, started_at: '2026-11-26T13:59:00+08:00', ended_at: '2026-11-26T14:21:00+08:00', model: 'gpt-future', elapsed_seconds: 1320 }
    const existing = { ...base(), attempts: [placeholder], attempt: 1, elapsed_seconds: 1200, llm_cost_usd: null, llm_cost_source: 'unavailable' }
    const fresh = {
      ...existing, attempts: [measured], elapsed_seconds: 960, recorded_at: '2026-11-27T00:00:00Z',
      steps: [{ name: 'judge', group: 'subagent', llm_cost_usd: null, tokens: 1234, ai_seconds: 40, wall_seconds: 960, machine_seconds: null, model: 'gpt-future', effort: 'high' }],
    }
    const merged = mergeRecord(existing, fresh)
    expect(merged.attempts).toHaveLength(1)
    expect(merged.attempts[0]).toMatchObject({ started_at: measured.started_at, model: 'gpt-future', llm_cost_usd: null })
    expect(merged.steps[0]).toMatchObject({ tokens: 1234, ai_seconds: 40 })
    expect(validateTaskMetrics(merged)).toEqual([])
    const repeated = mergeRecord(merged, { ...fresh, recorded_at: '2026-11-28T00:00:00Z' })
    expect(repeated.recorded_at).toBe(merged.recorded_at)
    expect(repeated.attempts).toEqual(merged.attempts)
  })

  it('fills missing step token and AI measurements for the same preserved rule attempt', () => {
    const rule = { ...hand, kind: 'rule', model: 'none', elapsed_seconds: 1, llm_cost_usd: 0, n: 1 }
    const existing = { ...base(), attempts: [rule], attempt: 1, elapsed_seconds: 1, llm_cost_usd: 0, llm_cost_source: 'reported' }
    const freshStep = { ...step(rule, 0), ai_seconds: 0 }
    const fresh = { ...existing, steps: [freshStep], recorded_at: '2026-11-27T00:00:00Z' }
    const merged = mergeRecord(existing, fresh)
    expect(merged.attempts[0]).toEqual(rule)
    expect(merged.steps[0]).toMatchObject({ tokens: 0, ai_seconds: 0 })
    expect(validateTaskMetrics(merged)).toEqual([])

    const measured = { ...existing, steps: [{ ...freshStep, tokens: 9, ai_seconds: 5 }] }
    expect(mergeRecord(measured, fresh).steps[0]).toMatchObject({ tokens: 9, ai_seconds: 5 })
  })
})

describe('carryOver (a later fire of the same round)', () => {
  const own = () => ({ ...base(), attempts: [{ ...hand, n: 1, kind: 'judge' }], attempt: 1, elapsed_seconds: 1200, llm_cost_usd: 0.4 })

  it('puts the earlier attempts first and this fire as one re-review attempt', () => {
    const out = carryOver({ record: own(), earlier: base(), parentChanged: false })
    expect(out.attempts.map((a) => a.kind)).toEqual(['judge', 'judge-repair', 're-review'])
    expect(out.attempt).toBe(3)
    expect(validateTaskMetrics(out)).toEqual([])
  })

  it('keeps priced earlier steps and folds current steps so their costs still sum to the carried record', () => {
    const earlier = { ...base(), steps: base().attempts.map((attempt) => step(attempt, 20)) }
    const current = { ...own(), steps: own().attempts.map((attempt) => step(attempt, 30)) }
    const out = carryOver({ record: current, earlier, parentChanged: false })
    expect(out.steps.map((item) => item.tokens)).toEqual([20, 20, 30])
    expect(out.steps.reduce((sum, item) => sum + item.llm_cost_usd, 0)).toBeCloseTo(out.llm_cost_usd)
    expect(validateTaskMetrics(out)).toEqual([])
  })

  it('names it re-run when the round parent build changed, and ignores another round', () => {
    expect(carryOver({ record: own(), earlier: base(), parentChanged: true }).attempts.at(-1).kind).toBe('re-run')
    expect(carryOver({ record: own(), earlier: { ...base(), round_id: 'grid@other' }, parentChanged: false })).toEqual(own())
  })

  it('the folded attempt carries the distinct thinking efforts of this fire, and none when unknown', () => {
    const record = { ...own(), attempts: [{ ...hand, n: 1, kind: 'judge', thinking_effort: 'high' }, { ...hand, n: 2, kind: 'hand', thinking_effort: 'high/low' }], attempt: 2, elapsed_seconds: 2400, llm_cost_usd: 0.8 }
    expect(carryOver({ record, earlier: base(), parentChanged: false }).attempts.at(-1).thinking_effort).toBe('high/low')
    expect('thinking_effort' in carryOver({ record: own(), earlier: base(), parentChanged: false }).attempts.at(-1)).toBe(false)
  })

  it('a re-merge of the same fire does not add the folded attempts again', () => {
    const first = carryOver({ record: own(), earlier: base(), parentChanged: false })
    expect(mergeRecord(first, own()).attempts).toHaveLength(3)
  })
})

describe('mergeRecord after a scheduled session (T32 follow-up)', () => {
  const NOW = new Date('2026-11-26T08:00:00Z')
  const common = { run: { runId: RUN_ID }, round: { pipeline: 'grid', version: '11.6.1200.0167', roundId: ROUND }, harnessVersion: '2.0.0', parentBuild: 'Multi#252' }
  const review = attemptOf({ kind: 'review', startedAt: '2026-11-26T04:00:00Z', endedAt: '2026-11-26T04:06:01Z', outcome: 'handed-off', elapsed: 361, cost: 1.5, model: 'claude-opus-5-5' })
  const handStage = attemptOf({ kind: 'hand-stage', startedAt: '2026-11-26T05:00:00Z', endedAt: '2026-11-26T05:30:00Z', outcome: 're-rendered', elapsed: 1800, cost: 0.2, model: 'claude-opus-5-5' })
  const endStep = (attempts) => reviewRunRecord({ common, cases: CASES, attempts, evidence: ['run.json'], now: NOW })
  const stamp = { skill: 'automation-review', runtime: 'claude', sessionId: 'sched-a-1', startedAt: '2026-11-26T04:00:00Z', endedAt: '2026-11-26T04:06:01Z' }

  it('a later end-step write keeps the record reported, the reported attempt once, the zeroed transcript attempt not re-added', () => {
    const [existing] = applySession({
      records: [endStep([review])], letter: 'A', caseKey: null, cost: sessionJsonCost(sessionJson()),
      startedAt: '2026-11-26T03:59:58Z', stamps: [stamp], now: '2026-11-26T07:00:00Z',
    }).changed
    const merged = mergeRecord(existing, endStep([review, handStage]))
    expect(merged.llm_cost_source).toBe('reported')
    expect(merged.attempts.map((a) => [a.kind, a.llm_cost_usd])).toEqual([['review', 0], ['scheduled-analyze', 3.16], ['hand-stage', 0.2]])
    expect(merged.llm_cost_usd).toBeCloseTo(3.36, 9)
    expect(merged.context.reported_session_ids).toBe('sched-a-1')
    expect(validateTaskMetrics(merged)).toEqual([])
  })

  it('aligns fresh transcript steps with preserved reported attempts', () => {
    const initial = { ...endStep([review]), steps: [step(review, 100)] }
    const [existing] = applySession({
      records: [initial], letter: 'A', caseKey: null, cost: sessionJsonCost(sessionJson()),
      startedAt: '2026-11-26T03:59:58Z', stamps: [stamp], now: '2026-11-26T07:00:00Z',
    }).changed
    const fresh = { ...endStep([review, handStage]), steps: [step(review, 100), step(handStage, 20)] }
    const merged = mergeRecord(existing, fresh)
    expect(merged.attempts.map((attempt) => attempt.kind)).toEqual(['review', 'scheduled-analyze', 'hand-stage'])
    expect(merged.steps.map((item) => item.name)).toEqual(['review', 'scheduled-analyze', 'hand-stage'])
    expect(merged.steps.reduce((sum, item) => sum + item.llm_cost_usd, 0)).toBeCloseTo(merged.llm_cost_usd)
    expect(validateTaskMetrics(merged)).toEqual([])
  })
})

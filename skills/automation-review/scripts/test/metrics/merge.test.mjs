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

  it('keeps the first call and a settled evaluation when the new write sees no settling event', () => {
    const settled = { ...base(), reference_verdict: 'SCRIPT', evaluation: { outcome_correct: true, evidence_sufficient: true, failure_category: 'IMAGE' } }
    const merged = mergeRecord(settled, { ...base(), agent_verdict: 'SCRIPT' })
    expect(merged).toMatchObject({ agent_verdict: 'IMAGE', reference_verdict: 'SCRIPT' })
    expect(merged.evaluation.outcome_correct).toBe(true)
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
})

// buildAuthorRunRecord: one qa-task-metrics/v1 wdio_author_run record per qa-wdio-author run (SPEC-author-metrics).
import { describe, expect, it } from 'vitest'
import { effortOf } from '../../../../../lib/task-metrics/effort.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { authorFactsOf } from '../../lib/metrics/facts.mjs'
import { buildAuthorRunRecord } from '../../lib/metrics/record.mjs'
import {
  FEATURE, OPUS, RUN_ID, T, effortB, implementerA, mainA, mainB1, mainB2, mainC, plannerA, plannerB, implementerB,
  runA, runB, runC, sessionA, sessionC, sessionsB, taskA, taskB, taskC, traceA, traceB, traceC, triggerA, usd,
} from './fixtures.mjs'

const base = { runId: RUN_ID, harnessVersion: '0.2.0', recordedAt: T('15:00:00'), evidence: ['run.json', 'trace.jsonl'] }
const stepSum = (record) => record.steps.reduce((sum, s) => sum + s.llm_cost_usd, 0)
const step = (record, name) => record.steps.find((s) => s.name === name)

const recordA = (over = {}) => buildAuthorRunRecord({
  ...base, traceRecords: traceA, sessions: [sessionA],
  facts: authorFactsOf({ task: taskA, run: runA, ciTrigger: triggerA }), effort: effortOf([]), ...over,
})
const recordB = (over = {}) => buildAuthorRunRecord({
  ...base, traceRecords: traceB, sessions: sessionsB,
  facts: authorFactsOf({ task: taskB, run: runB, ciTrigger: null }), effort: effortOf(effortB), ...over,
})
const recordC = () => buildAuthorRunRecord({
  ...base, traceRecords: traceC, sessions: [sessionC],
  facts: authorFactsOf({ task: taskC, run: runC, ciTrigger: null }), effort: effortOf([]),
})

describe('buildAuthorRunRecord: finalized', () => {
  const record = recordA()

  it('is a valid wdio_author_run record', () => {
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record).toMatchObject({
      schema: 'qa-task-metrics/v1', skill: 'qa-wdio-author', task_type: 'wdio_author_run',
      task_id: `wdio_author:${RUN_ID}`, run_id: RUN_ID, round_id: `${FEATURE}@author-${RUN_ID}`,
      agent_verdict: 'finalized', reference_verdict: null, build_id: 'author-ci-leaf#512', platform_version: null,
      product_area: 'unknown', model: OPUS, harness_version: '0.2.0', llm_cost_source: 'transcript',
      evidence: ['run.json', 'trace.jsonl'], human_intervention_minutes: 0, recorded_at: T('15:00:00'),
      evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    })
  })

  it('has one run attempt ending at finalize, and the cost of every entry once', () => {
    expect(record.attempts.map((a) => [a.n, a.kind, a.outcome, a.elapsed_seconds, a.cost_source])).toEqual([
      [1, 'run', 'finalize', 3600, 'transcript'],
    ])
    expect(record.llm_cost_usd).toBeCloseTo(usd([...mainA, ...plannerA, ...implementerA]), 12)
    expect(stepSum(record)).toBeCloseTo(record.llm_cost_usd, 12)
  })

  it('shows both subagents on their own stage steps', () => {
    expect(step(record, 'analyze').llm_cost_usd).toBeCloseTo(usd([mainA[1], ...plannerA]), 12)
    expect(step(record, 'author').llm_cost_usd).toBeCloseTo(usd([mainA[3], ...implementerA]), 12)
  })

  it('carries the run context', () => {
    expect(record.context).toEqual({
      jira_key: FEATURE, halt_stage: null, pr_number: 4321, ci_job: 'author-ci-leaf', plan_feedback_rounds: 0,
      session_count: 1, gate_wall_seconds: 600, unstamped_activity: 0,
    })
  })
})

describe('buildAuthorRunRecord: halted at plan, then resumed', () => {
  const record = recordB()

  it('is valid with a run attempt and a resume attempt', () => {
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record.attempt).toBe(2)
    expect(record.attempts.map((a) => [a.n, a.kind, a.outcome, a.elapsed_seconds])).toEqual([
      [1, 'run', 'plan-unconfirmed', 1200],
      [2, 'resume', 'ci-job-unconfirmed', 3600],
    ])
    expect(record.attempts[0].llm_cost_usd).toBeCloseTo(usd([...mainB1, ...plannerB]), 12)
    expect(record.attempts[1].llm_cost_usd).toBeCloseTo(usd([...mainB2, ...implementerB]), 12)
    expect(stepSum(record)).toBeCloseTo(record.llm_cost_usd, 12)
  })

  it('shows the plan-unconfirmed gate wall seconds and the reported minutes', () => {
    expect(step(record, 'plan-unconfirmed')).toMatchObject({ group: 'gate', status: 'ok', wall_seconds: 13498 })
    expect(record.human_intervention_minutes).toBe(7)
    expect(record.context).toMatchObject({ gate_wall_seconds: 13498, human_minutes_plan_unconfirmed: 7 })
  })

  it('is halted at ci_job with that gate still open', () => {
    expect(record).toMatchObject({ agent_verdict: 'halted', build_id: null })
    expect(record.context).toMatchObject({ halt_stage: 'ci_job', plan_feedback_rounds: 1, pr_number: 99, session_count: 2 })
    expect(step(record, 'ci-job-unconfirmed')).toMatchObject({ group: 'gate', status: 'open', wall_seconds: null })
  })
})

describe('buildAuthorRunRecord: failed at local_run', () => {
  const record = recordC()

  it('is a valid failed record whose attempt ends at local_run', () => {
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record.agent_verdict).toBe('failed')
    expect(record.attempts.map((a) => [a.kind, a.outcome])).toEqual([['run', 'local_run']])
    expect(record.llm_cost_usd).toBeCloseTo(usd(mainC), 12)
    expect(record.context).toMatchObject({ halt_stage: null, pr_number: null, gate_wall_seconds: 0 })
    expect(step(record, 'local_run')).toMatchObject({ status: 'failed', machine_seconds: 241 })
  })
})

describe('buildAuthorRunRecord: in progress', () => {
  it('is in-progress while a stage waits on a subagent', () => {
    const paused = recordA({ traceRecords: traceA.slice(0, 6), facts: authorFactsOf({ task: taskC, run: runC, ciTrigger: null }) })
    expect(paused.agent_verdict).toBe('in-progress')
    expect(validateTaskMetrics(paused)).toEqual([])
  })
})

const expectAllCostsNull = (record) => {
  expect(validateTaskMetrics(record)).toEqual([])
  expect(record.llm_cost_source).toBe('unavailable')
  expect(record.llm_cost_usd).toBeNull()
  expect(record.attempts.every((a) => a.llm_cost_usd === null)).toBe(true)
  expect(record.steps.every((s) => s.llm_cost_usd === null)).toBe(true)
}

describe('buildAuthorRunRecord: cost unavailable', () => {
  it('nulls every cost, token count and AI time when the only session has no transcript', () => {
    const record = recordA({ sessions: [{ ...sessionA, usage: null }] })
    expectAllCostsNull(record)
    expect(record.model).toBe('unknown')
    expect(record.steps.filter((s) => s.group === 'agent').every((s) => s.tokens === null && s.ai_seconds === null)).toBe(true)
    expect(step(record, 'local_run').machine_seconds).toBe(300)
  })

  it('nulls every cost when one of two sessions has no transcript', () => {
    const record = recordB({ sessions: [sessionsB[0], { ...sessionsB[1], usage: null }] })
    expectAllCostsNull(record)
    expect(record.attempts[0].cost_source).toBe('transcript')
    expect(record.attempts[1].cost_source).toBe('unavailable')
  })

  it('is unavailable when trace activity falls outside every stamped session', () => {
    const record = recordB({ sessions: [sessionsB[1]] })
    expectAllCostsNull(record)
    expect(record.context.unstamped_activity).toBeGreaterThan(0)
  })

  it('has one unstamped attempt spanning the trace when no session was stamped', () => {
    const record = buildAuthorRunRecord({
      ...base, traceRecords: traceC, sessions: [],
      facts: authorFactsOf({ task: taskC, run: runC, ciTrigger: null }), effort: effortOf([]),
    })
    expectAllCostsNull(record)
    expect(record.attempts.map((a) => [a.kind, a.started_at, a.ended_at, a.outcome])).toEqual([
      ['unstamped', T('11:00:01'), T('11:34:01'), 'local_run'],
    ])
    expect(record.context.session_count).toBe(0)
  })
})

describe('buildAuthorRunRecord: model and effort on every attempt and spending step (owner, 2026-11-30)', () => {
  it('names the model and effort on each step that spent tokens', () => {
    const record = recordA({ sessions: [{ ...sessionA, usage: { ...sessionA.usage, thinkingEffort: 'high' } }] })
    expect(validateTaskMetrics(record)).toEqual([])
    const spending = record.steps.filter((s) => s.tokens > 0)
    expect(spending.length).toBeGreaterThan(0)
    expect(spending.every((s) => typeof s.model === 'string' && s.effort === 'high')).toBe(true)
  })

  it('an attempt whose window used no tokens names the session model, not unknown', () => {
    const idle = { ...sessionA, usage: { main: [], subagents: [], active: [], thinkingEffort: 'high', sessionModel: OPUS } }
    const record = recordA({ sessions: [idle] })
    expect(record.attempts[0]).toMatchObject({ model: OPUS, thinking_effort: 'high' })
    expect(record.model).toBe(OPUS)
  })
})

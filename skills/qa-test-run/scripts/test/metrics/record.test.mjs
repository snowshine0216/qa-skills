// buildTestRunRecord: one qa-task-metrics/v1 test_run record per RUN_ID (SPEC-plan-run-metrics M3).
import { describe, expect, it } from 'vitest'
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { effortOf } from '../../../../../lib/task-metrics/effort.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { SUM_TOLERANCE } from '../../../../../lib/task-metrics/schema.mjs'
import { buildTestRunRecord } from '../../lib/metrics/record.mjs'

const T = (s) => `2026-11-26T${s}.000Z`
const OPUS = 'claude-opus-5-5'
const entry = (s, input, output = 0, model = OPUS) => ({ ts: T(s), model, input, output, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const usd = (entries) => costRow(entries, LLM_RATE_AUTHORITY).usd
const interval = (s, ms) => ({ ts: T(s), ms })

const finishedFacts = {
  state: 'finished', build: '11.6.0100.0042',
  counts: { pass: 5, fail: 1, blocked: 1, not_run: 0, total: 7 },
  defect_candidates: 1, automation_candidates: 2,
}

// Session 1: coordinator + lane 1 + lane 2; session 2 (resume): coordinator + lane 1 again.
const s1Main = [entry('10:00:00', 5000, 300), entry('10:20:00', 1000)]
const s1Lane1 = [entry('10:05:00', 3000, 200)]
const s1Lane2 = [entry('10:06:00', 2500, 100)]
const s2Main = [entry('12:00:00', 4000, 100)]
const s2Lane1 = [entry('12:05:00', 1500, 50)]

const twoSessions = [
  {
    sessionId: 'sess-1', runtime: 'claude', startedAt: T('10:00:00'), endedAt: T('10:30:00'),
    usage: {
      main: s1Main, active: [interval('10:00:00', 60_000)],
      subagents: [
        { task: 'Lane 1: sign in as QA_LANE_1 (env QA_LANE_1_USER)', usage: s1Lane1, active: [interval('10:05:00', 30_000)] },
        { task: 'Lane 2: sign in as QA_LANE_2', usage: s1Lane2, active: [interval('10:06:00', 20_000)] },
      ],
    },
  },
  {
    sessionId: 'sess-2', runtime: 'claude', startedAt: T('12:00:00'), endedAt: T('12:10:00'),
    usage: {
      main: s2Main, active: [interval('12:00:00', 40_000)],
      subagents: [{ task: 'Resume lane QA_LANE_1_USER at TC-04', usage: s2Lane1, active: [interval('12:05:00', 10_000)] }],
    },
  },
]

const base = {
  runId: '20261126-1000', jiraKey: 'BCIN-7001', harnessVersion: '0.2.0', recordedAt: T('12:10:05'),
  sessions: twoSessions, facts: finishedFacts, effort: { minutes: 0, byActivity: {} },
  gateWallSeconds: 150, evidence: ['test-results.md'],
}

const stepSum = (record) => record.steps.reduce((s, step) => s + step.llm_cost_usd, 0)

describe('buildTestRunRecord: a run resumed in two sessions', () => {
  const record = buildTestRunRecord(base)

  it('is a valid test_run record', () => {
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record).toMatchObject({
      schema: 'qa-task-metrics/v1', skill: 'qa-test-run', task_type: 'test_run', task_id: 'test_run:20261126-1000',
      run_id: '20261126-1000', round_id: 'BCIN-7001@run-20261126-1000', harness_version: '0.2.0',
      agent_verdict: 'finished', reference_verdict: null, build_id: '11.6.0100.0042', platform_version: null,
      product_area: 'unknown', model: OPUS, llm_cost_source: 'transcript', evidence: ['test-results.md'],
      evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    })
  })

  it('has one session attempt per session; earlier ones stopped, the last carries the run state', () => {
    expect(record.attempt).toBe(2)
    expect(record.attempts.map((a) => [a.n, a.kind, a.outcome, a.elapsed_seconds, a.cost_source, a.model])).toEqual([
      [1, 'session', 'stopped', 1800, 'transcript', OPUS],
      [2, 'session', 'finished', 600, 'transcript', OPUS],
    ])
    expect(record.attempts[0]).toMatchObject({ started_at: T('10:00:00'), ended_at: T('10:30:00') })
    expect(record.attempts[0].llm_cost_usd).toBeCloseTo(usd([...s1Main, ...s1Lane1, ...s1Lane2]), 12)
    expect(record.elapsed_seconds).toBe(2400)
  })

  it('prices the record as the sum of its attempts', () => {
    expect(record.llm_cost_usd).toBeCloseTo(usd([...s1Main, ...s1Lane1, ...s1Lane2, ...s2Main, ...s2Lane1]), 12)
  })

  it('has a coordinator step and one merged lane step per lane', () => {
    expect(record.steps.map((s) => [s.name, s.group])).toEqual([['coordinator', 'agent'], ['lane-1', 'lane'], ['lane-2', 'lane']])
    const [coordinator, lane1, lane2] = record.steps
    expect(coordinator.llm_cost_usd).toBeCloseTo(usd([...s1Main, ...s2Main]), 12)
    expect(coordinator.ai_seconds).toBe(100)
    expect(lane1.llm_cost_usd).toBeCloseTo(usd([...s1Lane1, ...s2Lane1]), 12)
    expect(lane1.tokens).toBe(4750)
    expect(lane1.ai_seconds).toBe(40)
    expect(lane2.tokens).toBe(2600)
  })

  it('has step costs that sum to the record cost', () => {
    expect(Math.abs(stepSum(record) - record.llm_cost_usd)).toBeLessThanOrEqual(SUM_TOLERANCE)
  })

  it('fills the context from facts, lanes and sessions', () => {
    expect(record.context).toEqual({
      jira_key: 'BCIN-7001', cases_pass: 5, cases_fail: 1, cases_blocked: 1, cases_not_run: 0, cases_total: 7,
      defect_candidates: 1, automation_candidates: 2, lane_count: 2, session_count: 2, gate_wall_seconds: 150,
      unstamped_activity: 0,
    })
  })

  it('takes an explicit lane count over the lane steps', () => {
    expect(buildTestRunRecord({ ...base, laneCount: 3 }).context.lane_count).toBe(3)
  })

  it('does not mutate its input', () => {
    const frozen = structuredClone(base)
    const snapshot = structuredClone(frozen)
    buildTestRunRecord(frozen)
    expect(frozen).toEqual(snapshot)
  })
})

describe('buildTestRunRecord: verdict and outcome', () => {
  it('is paused when the run paused', () => {
    const record = buildTestRunRecord({ ...base, facts: { ...finishedFacts, state: 'paused' } })
    expect(record.agent_verdict).toBe('paused')
    expect(record.attempts.at(-1).outcome).toBe('paused')
    expect(validateTaskMetrics(record)).toEqual([])
  })

  it('has a null verdict and a stopped last attempt when the state is not finished or paused', () => {
    const record = buildTestRunRecord({ ...base, facts: { ...finishedFacts, state: 'running' } })
    expect(record.agent_verdict).toBeNull()
    expect(record.attempts.at(-1).outcome).toBe('stopped')
  })
})

describe('buildTestRunRecord: subagents with no lane', () => {
  it('puts them in one subagents step and still sums', () => {
    const session = {
      sessionId: 's', runtime: 'claude', startedAt: T('10:00:00'), endedAt: T('10:10:00'),
      usage: {
        main: [entry('10:00:00', 100)], active: null,
        subagents: [
          { task: 'Draft defect candidates', usage: [entry('10:02:00', 200)], active: null },
          { task: 'QA_LANE_1 vs QA_LANE_2 diff', usage: [entry('10:03:00', 400)], active: null },
        ],
      },
    }
    const record = buildTestRunRecord({ ...base, sessions: [session] })
    expect(record.steps.map((s) => [s.name, s.group, s.tokens])).toEqual([['coordinator', 'agent', 100], ['subagents', 'subagent', 600]])
    expect(record.steps[0].ai_seconds).toBeNull()
    expect(record.context.lane_count).toBe(0)
    expect(Math.abs(stepSum(record) - record.llm_cost_usd)).toBeLessThanOrEqual(SUM_TOLERANCE)
    expect(validateTaskMetrics(record)).toEqual([])
  })
})

describe('buildTestRunRecord: a session with no transcript', () => {
  const sessions = [twoSessions[0], { ...twoSessions[1], runtime: 'codex', usage: null }]
  const record = buildTestRunRecord({ ...base, sessions })

  it('is an unavailable record that still validates', () => {
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record.llm_cost_source).toBe('unavailable')
    expect(record.llm_cost_usd).toBeNull()
  })

  it('marks only the unmeasured attempt unavailable, and nulls every attempt cost (contract rule)', () => {
    expect(record.attempts.map((a) => [a.cost_source, a.model])).toEqual([['transcript', OPUS], ['unavailable', 'unknown']])
    expect(record.attempts.map((a) => a.llm_cost_usd)).toEqual([null, null])
  })

  it('keeps the step shape with every cost, token and ai-time null (partial is unknown)', () => {
    expect(record.steps.map((s) => s.name)).toEqual(['coordinator', 'lane-1', 'lane-2'])
    expect(record.steps.every((s) => s.llm_cost_usd === null && s.tokens === null && s.ai_seconds === null)).toBe(true)
  })

  it('is unavailable with a coordinator step only when no session has a transcript', () => {
    const none = buildTestRunRecord({ ...base, sessions: [{ ...twoSessions[0], usage: null }] })
    expect(validateTaskMetrics(none)).toEqual([])
    expect(none.model).toBe('unknown')
    expect(none.steps.map((s) => s.name)).toEqual(['coordinator'])
  })
})

describe('buildTestRunRecord: an unpriced model', () => {
  it('makes the record unavailable but keeps tokens known', () => {
    const session = {
      ...twoSessions[1],
      usage: { main: [entry('12:00:00', 10, 0, 'mystery-model')], active: null, subagents: [] },
    }
    const record = buildTestRunRecord({ ...base, sessions: [session] })
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record.llm_cost_source).toBe('unavailable')
    expect(record.steps[0]).toMatchObject({ llm_cost_usd: null, tokens: 10 })
  })
})

describe('buildTestRunRecord: human effort', () => {
  it('sums the effort entries and adds a context key per activity', () => {
    const at = '2026-11-26T10:00:00+08:00'
    const line = (activity, minutes) => ({ schema: 'qa-human-effort/v1', at, skill: 'qa-test-run', activity, minutes, round: '20261126-1000', note: null })
    const effort = effortOf([line('start-approval', 3), line('candidate-review', 12), line('candidate-review', 4.5), line('upload-confirm', 1)])
    const record = buildTestRunRecord({ ...base, effort })
    expect(record.human_intervention_minutes).toBe(20.5)
    expect(record.context).toMatchObject({
      human_minutes_start_approval: 3, human_minutes_candidate_review: 16.5, human_minutes_upload_confirm: 1,
    })
    expect(validateTaskMetrics(record)).toEqual([])
  })

  it('records 0 minutes and no activity keys when there is no effort', () => {
    const record = buildTestRunRecord({ ...base, effort: undefined })
    expect(record.human_intervention_minutes).toBe(0)
    expect(Object.keys(record.context).some((k) => k.startsWith('human_minutes_'))).toBe(false)
  })
})

describe('buildTestRunRecord: unknown facts', () => {
  it('keeps unknown counts, build and gate clock null', () => {
    const facts = { state: 'paused', build: null, counts: { pass: null, fail: null, blocked: null, not_run: null, total: null }, defect_candidates: null, automation_candidates: null }
    const record = buildTestRunRecord({ ...base, facts, gateWallSeconds: undefined })
    expect(record.build_id).toBeNull()
    expect(record.context).toMatchObject({ cases_pass: null, cases_total: null, defect_candidates: null, gate_wall_seconds: null })
    expect(validateTaskMetrics(record)).toEqual([])
  })
})

describe('buildTestRunRecord: agent activity outside every stamped session', () => {
  it('changes nothing but the count when every activity timestamp is inside a stamp', () => {
    const inside = buildTestRunRecord({ ...base, activity: [T('10:00:00'), T('10:15:00'), '2026-11-26T20:10:00+08:00'] })
    expect(inside).toEqual(buildTestRunRecord(base))
    expect(inside.llm_cost_source).toBe('transcript')
    expect(inside.context.unstamped_activity).toBe(0)
  })

  it('makes the record unavailable, with null attempt and step costs, still valid', () => {
    const record = buildTestRunRecord({ ...base, activity: [T('10:15:00'), T('11:00:00')] })
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record.llm_cost_source).toBe('unavailable')
    expect(record.llm_cost_usd).toBeNull()
    expect(record.attempts.map((a) => a.llm_cost_usd)).toEqual([null, null])
    expect(record.steps.every((s) => s.llm_cost_usd === null)).toBe(true)
    expect(record.steps[1].tokens).toBe(4750)
    expect(record.context.unstamped_activity).toBe(1)
  })

  it('ignores activity values that are not timestamps', () => {
    const record = buildTestRunRecord({ ...base, activity: [null, 42, 'not a time'] })
    expect(record.llm_cost_source).toBe('transcript')
    expect(record.context.unstamped_activity).toBe(0)
  })

  it('gives one unstamped, unavailable attempt spanning the activity when there is no session', () => {
    const record = buildTestRunRecord({ ...base, sessions: [], activity: [T('09:10:00'), T('09:00:00'), T('09:20:00')] })
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record).toMatchObject({ llm_cost_usd: null, llm_cost_source: 'unavailable', attempt: 1, elapsed_seconds: 1200, model: 'unknown' })
    expect(record.attempts).toEqual([{
      n: 1, kind: 'unstamped', started_at: T('09:00:00'), ended_at: T('09:20:00'), outcome: 'finished',
      model: 'unknown', elapsed_seconds: 1200, llm_cost_usd: null, cost_source: 'unavailable',
    }])
    expect(record.steps.map((s) => [s.name, s.llm_cost_usd, s.tokens, s.ai_seconds])).toEqual([['coordinator', null, null, null]])
    expect(record.context).toMatchObject({ session_count: 0, unstamped_activity: 3 })
  })
})

describe('buildTestRunRecord: model and effort on every spending step (owner, 2026-11-30)', () => {
  it('names the session model and effort on each step that spent tokens', () => {
    const sessions = twoSessions.map((s) => ({ ...s, usage: { ...s.usage, thinkingEffort: 'high' } }))
    const record = buildTestRunRecord({ ...base, sessions })
    expect(validateTaskMetrics(record)).toEqual([])
    const spending = record.steps.filter((s) => s.tokens > 0)
    expect(spending.length).toBeGreaterThan(0)
    expect(spending.every((s) => s.model === OPUS && s.effort === 'high')).toBe(true)
    expect(record.attempts.every((a) => a.thinking_effort === 'high')).toBe(true)
  })
})

describe('buildTestRunRecord: an idle window names the session model', () => {
  it('uses the session model when the window used no tokens', () => {
    const idle = { ...twoSessions[0], usage: { main: [], active: [], subagents: [], thinkingEffort: 'high', sessionModel: OPUS } }
    const record = buildTestRunRecord({ ...base, sessions: [idle] })
    expect(record.attempts[0]).toMatchObject({ model: OPUS, thinking_effort: 'high' })
    expect(record.model).toBe(OPUS)
  })
})

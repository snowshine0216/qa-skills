// One qa-task-metrics/v1 `plan_round` record per closed plan round (SPEC-plan-run-metrics M2).
import { describe, expect, it } from 'vitest'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { machineByRound } from '../../lib/metrics/formalTime.mjs'
import { buildPlanRoundRecord } from '../../lib/metrics/record.mjs'
import { planRounds } from '../../lib/metrics/rounds.mjs'

const FOLDER = 'BCIN-6386-formal'
const KEY = 'BCIN-6386'
const at = (minute, second = 0) =>
  `2026-11-24T10:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}.000Z`
const stage = (ts, name, lifecycle, reason = null) =>
  ({ schema_version: 1, kind: 'stage', ts, stage: name, lifecycle, reason, error: null })
// The shape lib/run-trace/cli/stage.mjs writes: status ok, the decision in its own field.
const decision = (ts, value, reason = null) =>
  ({ kind: 'step', ts, stage: 'owner-review', name: 'owner-decision', status: 'ok', reason, decision: value })

const roundTwoStages = (formalStage) => [
  stage(at(5), 'model-author', 'open'), stage(at(6), 'model-author', 'close'),
  stage(at(6), 'model-run', 'open'), stage(at(6, 30), 'model-run', 'close'),
  stage(at(6, 30), formalStage, 'open'), stage(at(7), formalStage, 'close'),
]

const traceOf = ({ formalStage = 'coverage', reason = 'tighten AC-3' } = {}) => [
  stage(at(1), 'draft', 'open'), stage(at(2), 'draft', 'close'),
  stage(at(3), 'owner-review', 'open'), stage(at(4), 'owner-review', 'close'),
  decision(at(4), 'changes-requested', reason),
  ...roundTwoStages(formalStage),
  stage(at(7), 'owner-review', 'open'), stage(at(8), 'owner-review', 'close', 'owner-minutes:2.5'),
  decision(at(8), 'approved'),
  stage(at(10), 'detailed', 'open'), stage(at(12), 'detailed', 'close'),
  stage(at(13), 'owner-review', 'open'), stage(at(15), 'owner-review', 'close'),
]

const entry = (ts, k = 1) => ({ ts, model: 'claude-opus-5-5', input: 1000 * k, output: 200 * k, cacheRead: 5000, cacheCreation: 300 })
const interval = (ts, ms = 4000) => ({ ts, ms })

const s1Main = [entry(at(1, 30)), entry(at(2, 30)), entry(at(3, 30), 2), entry(at(4)), entry(at(4, 20), 3)]
const s2Main = [entry(at(5, 30)), entry(at(6, 15), 2), entry(at(6, 40)), entry(at(7, 30)), entry(at(11), 4), entry(at(14)), entry(at(15, 30), 9)]
const s2Sub = [entry(at(5, 40), 5), entry(at(9), 6)]

const session1 = {
  sessionId: 's1', runtime: 'claude', startedAt: at(0), endedAt: at(4, 30),
  usage: { main: s1Main, subagents: [], active: s1Main.map((e) => interval(e.ts)) },
}
const session2 = {
  sessionId: 's2', runtime: 'claude', startedAt: at(5), endedAt: at(16),
  usage: { main: s2Main, subagents: [{ usage: s2Sub, active: s2Sub.map((e) => interval(e.ts, 1000)), task: 'draft the model' }], active: s2Main.map((e) => interval(e.ts)) },
}

const MACHINE_INPUT = {
  tlcRuns: [{ startedAt: at(6, 5), wallMs: 42_400 }],
  coverage: { at: at(6, 45), wallMs: 3000 },
  pbtRuns: [
    { featureKey: KEY, startedAt: at(6, 50), wallMs: 90_000 },
    { featureKey: null, startedAt: at(6, 50), wallMs: 5000 },
    { featureKey: KEY, startedAt: at(20), wallMs: 70_000 },
  ],
  featureKey: KEY,
}

const recordsOf = ({ trace = traceOf(), sessions = [session1, session2], effort = {}, activity } = {}) => {
  const rounds = planRounds(trace)
  const machine = machineByRound({ rounds, ...MACHINE_INPUT })
  return rounds.map((round) => buildPlanRoundRecord({
    folder: FOLDER, round, sessions, machine: machine[round.n], facts: { cases: 12, questions: 3, hasModel: true },
    effortMinutes: effort[round.n] ?? null, harnessVersion: '0.2.0', recordedAt: '2026-11-24T10:20:00.000Z',
    evidence: ['trace.jsonl'], ...(activity ? { activity } : {}),
  }))
}

const stepNamed = (record, name) => record.steps.find((s) => s.name === name)
const sum = (list) => list.reduce((a, b) => a + b, 0)

describe('buildPlanRoundRecord: three rounds over two sessions', () => {
  const records = recordsOf({ effort: { 1: 3 } })

  it('builds a valid record per round', () => {
    expect(records).toHaveLength(3)
    records.forEach((r) => expect(validateTaskMetrics(r)).toEqual([]))
  })

  it('sums to the priced session total up to the last close, counting no entry twice', () => {
    const upToClose = (list) => list.filter((e) => Date.parse(e.ts) <= Date.parse(at(15)))
    const total = costSessionUsage({ main: [...upToClose(s1Main), ...upToClose(s2Main)], subagents: [{ id: 'a', usage: upToClose(s2Sub) }] })
    expect(sum(records.map((r) => r.llm_cost_usd))).toBeCloseTo(total.usd, 12)
    const tokens = total.tokens.input + total.tokens.output + total.tokens.cacheRead + total.tokens.cacheCreation
    expect(sum(records.flatMap((r) => r.steps.map((s) => s.tokens)))).toBe(tokens)
  })

  it('has one attempt per session slice, clipped to the round', () => {
    const slices = records.map((r) => r.attempts.map((a) => [a.started_at, a.ended_at]))
    expect(slices).toEqual([
      [[at(0), at(4)]],
      [[at(4), at(4, 30)], [at(5), at(8)]],
      [[at(8), at(15)]],
    ])
    expect(records[1].attempts.map((a) => [a.kind, a.outcome, a.model, a.elapsed_seconds, a.cost_source]))
      .toEqual([['session', 'stopped', 'claude-opus-5-5', 30, 'transcript'], ['session', 'stopped', 'claude-opus-5-5', 180, 'transcript']])
    expect(records.map((r) => r.attempt)).toEqual([1, 2, 1])
    expect(records.map((r) => r.context.session_count)).toEqual([1, 2, 1])
  })

  it('names the round, its plan status and the owner decision', () => {
    expect(records.map((r) => [r.task_id, r.round_id, r.run_id, r.task_type, r.skill])).toEqual([
      [`plan_round:${FOLDER}:r1`, `${KEY}@plan-r1`, FOLDER, 'plan_round', 'qa-test-plan'],
      [`plan_round:${FOLDER}:r2`, `${KEY}@plan-r2`, FOLDER, 'plan_round', 'qa-test-plan'],
      [`plan_round:${FOLDER}:r3`, `${KEY}@plan-r3`, FOLDER, 'plan_round', 'qa-test-plan'],
    ])
    expect(records.map((r) => r.agent_verdict)).toEqual(['skeleton', 'skeleton', 'detailed'])
    expect(records.map((r) => r.reference_verdict)).toEqual(['changes-requested', 'approved', null])
    expect(records.map((r) => r.context.decision_reason)).toEqual(['tighten AC-3', null, null])
  })

  it('takes owner minutes from the gate, else the effort log, else 0 marked unreported', () => {
    expect(records.map((r) => r.human_intervention_minutes)).toEqual([3, 2.5, 0])
    expect(records.map((r) => r.context.owner_minutes_reported)).toEqual([1, 1, 0])
  })

  it('fills the flat context', () => {
    expect(records[1].context).toMatchObject({
      jira_key: KEY, folder: FOLDER, stage: 'skeleton', gate_wall_seconds: 60, cases: 12, questions: 3, has_model: 1,
      tla_machine_seconds: 45, pbt_machine_seconds: 90, pbt_runs: 1,
    })
  })

  it('maps stages to step groups, with the subagent on the stage of its first entry', () => {
    expect(records[1].steps.map((s) => [s.name, s.group])).toEqual([
      ['model-author', 'tla'], ['model-run', 'tla'], ['coverage', 'tla'], ['owner-review', 'gate'],
      ['(between steps)', 'unrecorded'], ['pbt', 'pbt'],
    ])
    expect(stepNamed(records[1], 'model-author').tokens).toBe(entry(at(0)).input + 200 + 5300 + entry(at(0), 5).input + 1000 + 5300)
    expect(records[0].steps.map((s) => [s.name, s.group])).toEqual([['draft', 'agent'], ['owner-review', 'gate'], ['(between steps)', 'unrecorded']])
    expect(stepNamed(records[2], '(between steps)').tokens).toBe(6000 + 1200 + 5300)
  })

  it('adds TLA+ machine seconds to the model-run and coverage steps', () => {
    expect(stepNamed(records[1], 'model-run').machine_seconds).toBe(42)
    expect(stepNamed(records[1], 'coverage').machine_seconds).toBe(3)
  })

  it('adds a machine-only pbt step when PBT ran with no traced pbt stage', () => {
    expect(stepNamed(records[1], 'pbt')).toEqual({
      name: 'pbt', group: 'pbt', llm_cost_usd: 0, tokens: 0, ai_seconds: 0, wall_seconds: null, machine_seconds: 90, status: 'ok',
    })
    expect(records[2].steps.some((s) => s.name === 'pbt')).toBe(false)
  })
})

describe('buildPlanRoundRecord: a traced pbt stage', () => {
  it('puts the PBT machine seconds on the traced pbt step', () => {
    const [, round2] = recordsOf({ trace: traceOf({ formalStage: 'pbt' }) })
    expect(validateTaskMetrics(round2)).toEqual([])
    const pbt = round2.steps.filter((s) => s.name === 'pbt')
    expect(pbt).toHaveLength(1)
    expect(pbt[0]).toMatchObject({ group: 'pbt', machine_seconds: 90, wall_seconds: 30 })
    expect(pbt[0].tokens).toBeGreaterThan(0)
  })
})

describe('buildPlanRoundRecord: unavailable usage', () => {
  const records = recordsOf({ sessions: [session1, { ...session2, usage: null }] })

  it('makes a round touched by an unread session unavailable, with null step costs, still valid', () => {
    records.forEach((r) => expect(validateTaskMetrics(r)).toEqual([]))
    expect(records.map((r) => r.llm_cost_source)).toEqual(['transcript', 'unavailable', 'unavailable'])
    expect(records[1].llm_cost_usd).toBeNull()
    expect(records[1].attempts.map((a) => a.llm_cost_usd)).toEqual([null, null])
    expect(records[1].steps.every((s) => s.llm_cost_usd === null)).toBe(true)
    expect(records[2].attempts[0].model).toBe('unknown')
  })

  it('makes a round with no stamped session unavailable, still valid', () => {
    const [round1] = recordsOf({ sessions: [] })
    expect(validateTaskMetrics(round1)).toEqual([])
    expect(round1.llm_cost_source).toBe('unavailable')
    expect(round1.context.session_count).toBe(0)
  })
})

describe('buildPlanRoundRecord: agent activity outside every stamped session', () => {
  // Round 2 is (at(4), at(8)]; its only overlapping stamp is a 1 s tail of session 1, and a PBT run starts at(6, 50).
  const tail = { ...session1, endedAt: at(4, 1) }
  const [round1, round2] = recordsOf({ sessions: [tail], activity: [at(1), at(6, 50)] })

  it('makes the round unavailable, with null attempt and step costs, still valid', () => {
    expect(validateTaskMetrics(round2)).toEqual([])
    expect(round2.llm_cost_usd).toBeNull()
    expect(round2.llm_cost_source).toBe('unavailable')
    expect(round2.attempts.map((a) => [a.llm_cost_usd, a.cost_source])).toEqual([[null, 'unavailable']])
    expect(round2.steps.every((s) => s.llm_cost_usd === null)).toBe(true)
    expect(round2.context.unstamped_activity).toBe(1)
    expect(stepNamed(round2, 'pbt').machine_seconds).toBe(90)
  })

  it('leaves a round whose activity is inside a stamp priced from the transcript', () => {
    expect(round1.llm_cost_source).toBe('transcript')
    expect(round1.llm_cost_usd).toBeGreaterThan(0)
    expect(round1.context.unstamped_activity).toBe(0)
  })

  it('changes nothing but the count when every activity timestamp is inside a stamp', () => {
    const inside = recordsOf({ activity: [at(1), at(6, 5), at(6, 45), at(6, 50), at(10)] })
    const plain = recordsOf()
    expect(inside).toEqual(plain)
    expect(inside.map((r) => r.llm_cost_source)).toEqual(['transcript', 'transcript', 'transcript'])
    expect(inside.map((r) => r.context.unstamped_activity)).toEqual([0, 0, 0])
  })

  it('counts 0 unstamped activity when no activity is given', () => {
    expect(recordsOf().map((r) => r.context.unstamped_activity)).toEqual([0, 0, 0])
  })
})

describe('buildPlanRoundRecord: decision reason safety', () => {
  it('stores a secret-looking reason as null', () => {
    const [round1] = recordsOf({ trace: traceOf({ reason: 'see https://admin:hunter2@host/x' }) })
    expect(round1.reference_verdict).toBe('changes-requested')
    expect(round1.context.decision_reason).toBeNull()
    expect(validateTaskMetrics(round1)).toEqual([])
  })
})

describe('buildPlanRoundRecord: purity', () => {
  const deepFreeze = (v) => (v && typeof v === 'object' ? Object.freeze(Object.values(v).forEach(deepFreeze) ?? v) : v)

  it('does not mutate the round, sessions or machine time', () => {
    const rounds = deepFreeze(planRounds(traceOf()))
    const sessions = deepFreeze([structuredClone(session1), structuredClone(session2)])
    const machine = deepFreeze(machineByRound({ rounds, ...MACHINE_INPUT }))
    const build = () => buildPlanRoundRecord({ folder: FOLDER, round: rounds[1], sessions, machine: machine[2], harnessVersion: '0.2.0', recordedAt: '2026-11-24T10:20:00.000Z' })
    expect(build).not.toThrow()
    expect(build()).toEqual(build())
  })
})

describe('buildPlanRoundRecord: model and effort on every attempt and spending step (owner, 2026-11-30)', () => {
  const withIdentity = (s, effort) => ({ ...s, usage: { ...s.usage, thinkingEffort: effort, sessionModel: 'claude-opus-5-5' } })

  it('names the model and effort on every attempt and on each step that spent tokens', () => {
    const records = recordsOf({ sessions: [withIdentity(session1, 'high'), withIdentity(session2, 'medium')] })
    records.forEach((r) => {
      expect(validateTaskMetrics(r)).toEqual([])
      expect(r.attempts.every((a) => a.model === 'claude-opus-5-5' && typeof a.thinking_effort === 'string')).toBe(true)
      expect(r.steps.filter((s) => s.tokens > 0).every((s) => s.model === 'claude-opus-5-5' && typeof s.effort === 'string')).toBe(true)
    })
  })

  it('an attempt whose round window used no tokens names the session model, not unknown', () => {
    const idle = { ...withIdentity(session1, 'high'), usage: { main: [], subagents: [], active: [], thinkingEffort: 'high', sessionModel: 'claude-sonnet-5-5' } }
    const [first] = recordsOf({ sessions: [idle] })
    expect(first.attempts[0]).toMatchObject({ model: 'claude-sonnet-5-5', thinking_effort: 'high' })
    expect(first.model).toBe('claude-sonnet-5-5')
  })
})

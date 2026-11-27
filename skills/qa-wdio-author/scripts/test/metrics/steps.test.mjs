// authorStepsOf: one agent step per trace stage, owner-wait gaps as gate steps, subagents on their stage.
import { describe, expect, it } from 'vitest'
import { BETWEEN_STEPS } from '../../../../../lib/task-metrics/ownCost.mjs'
import { haltGapsOf } from '../../lib/metrics/halts.mjs'
import { authorStepsOf } from '../../lib/metrics/steps.mjs'
import {
  IMPLEMENTER_TASK, PLANNER_TASK, entry, implementerA, implementerB, mainA, mainB2, plannerA,
  sessionA, sessionC, sessionsB, traceA, traceB, traceC, usd,
} from './fixtures.mjs'

const byName = (steps) => Object.fromEntries(steps.map((s) => [s.name, s]))
const stepsFor = (trace, sessions) => authorStepsOf({
  traceRecords: trace, gaps: haltGapsOf(trace, sessions), usages: sessions.map((s) => s.usage),
})

describe('authorStepsOf: a finalized run answered in one session', () => {
  const steps = stepsFor(traceA, [sessionA])
  const named = byName(steps)

  it('has one step per stage in trace order, the plan gate after plan, and the rest last', () => {
    expect(steps.map((s) => s.name)).toEqual([
      'init', 'inputs', 'analyze', 'plan', 'plan-unconfirmed', 'bind', 'author',
      'local_run', 'pr', 'ci_job', 'ci_run', 'finalize', BETWEEN_STEPS,
    ])
    expect(steps.filter((s) => s.group === 'agent')).toHaveLength(11)
  })

  it('adds the planner cost to analyze and the implementer cost to author', () => {
    expect(named.analyze.llm_cost_usd).toBeCloseTo(usd([mainA[1], ...plannerA]), 12)
    expect(named.author.llm_cost_usd).toBeCloseTo(usd([mainA[3], ...implementerA]), 12)
    expect(named.analyze.ai_seconds).toBe(40)
    expect(named.author.ai_seconds).toBe(120)
  })

  it('makes the owner wait a gate step and cuts it out of the plan wall time', () => {
    expect(named['plan-unconfirmed']).toMatchObject({
      group: 'gate', phase: 'plan', status: 'ok', wall_seconds: 600, machine_seconds: null,
    })
    expect(named['plan-unconfirmed'].llm_cost_usd).toBeCloseTo(usd([mainA[2]]), 12)
    expect(named.plan).toMatchObject({ group: 'agent', status: 'ok', wall_seconds: 3 })
  })

  it('reports local_run and ci_run wall time as machine seconds', () => {
    expect(named.local_run).toMatchObject({ wall_seconds: 300, machine_seconds: 300 })
    expect(named.ci_run).toMatchObject({ wall_seconds: 1200, machine_seconds: 1200 })
    expect(named.pr.machine_seconds).toBeNull()
  })

  it('prices every entry exactly once', () => {
    const total = steps.reduce((sum, s) => sum + s.llm_cost_usd, 0)
    expect(total).toBeCloseTo(usd([...mainA, ...plannerA, ...implementerA]), 12)
    expect(named[BETWEEN_STEPS]).toMatchObject({ group: 'unrecorded' })
  })
})

describe('authorStepsOf: halted at plan, resumed, halted again at ci_job', () => {
  const named = byName(stepsFor(traceB, sessionsB))

  it('closes the plan gate at the resume session start and leaves the ci_job gate open', () => {
    expect(named['plan-unconfirmed']).toMatchObject({ group: 'gate', status: 'ok', wall_seconds: 13498 })
    expect(named['ci-job-unconfirmed']).toMatchObject({
      group: 'gate', phase: 'ci_job', status: 'open', wall_seconds: null, llm_cost_usd: 0, tokens: 0,
    })
    expect(named.ci_job).toMatchObject({ status: 'open', wall_seconds: 2 })
    expect(named.plan.wall_seconds).toBe(8)
  })

  it('keeps AI time unknown when no session has active intervals', () => {
    expect(named.author.ai_seconds).toBeNull()
    expect(named.author.llm_cost_usd).toBeCloseTo(usd([mainB2[0], ...implementerB]), 12)
  })
})

describe('authorStepsOf: failed at local_run', () => {
  it('marks the red stage failed with its machine time', () => {
    const named = byName(stepsFor(traceC, [sessionC]))
    expect(named.local_run).toMatchObject({ status: 'failed', machine_seconds: 241, wall_seconds: 241 })
  })
})

describe('authorStepsOf: which stage a subagent belongs to', () => {
  const usageWith = (subagent) => [{ main: [], active: null, subagents: [subagent] }]
  const stageOf = (subagent) => authorStepsOf({ traceRecords: traceA, gaps: [], usages: usageWith(subagent) })
    .find((s) => s.tokens > 0)?.name

  it('puts the implementer on author even when its work falls in another stage window', () => {
    expect(stageOf({ task: IMPLEMENTER_TASK, usage: [entry('10:15:05', 100)], active: null })).toBe('author')
  })

  it('puts the planner on analyze by its agent type when its task text is unknown', () => {
    expect(stageOf({ agentType: 'qa-wdio-planner', task: null, usage: [entry('10:40:00', 100)], active: null })).toBe('analyze')
    expect(stageOf({ task: PLANNER_TASK, usage: [entry('10:40:00', 100)], active: null })).toBe('analyze')
  })

  it('falls back to the stage whose window holds its first entry, else the rest', () => {
    expect(stageOf({ task: 'other', usage: [entry('10:31:00', 100)], active: null })).toBe('local_run')
    expect(stageOf({ task: 'other', usage: [entry('10:58:00', 100)], active: null })).toBe(BETWEEN_STEPS)
  })
})

describe('authorStepsOf: nothing traced', () => {
  it('has no step without a trace or usage', () => {
    expect(authorStepsOf({ traceRecords: [], gaps: [], usages: [] })).toEqual([])
  })
})

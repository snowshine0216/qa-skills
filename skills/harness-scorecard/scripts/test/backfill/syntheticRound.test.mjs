import { describe, expect, it } from 'vitest'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { planStageOf, syntheticPlanRecord, syntheticRound } from '../../lib/backfill/syntheticRound.mjs'

const END = '2026-11-18T10:04:47.834Z'
const stage = (name, lifecycle, ts) => ({ kind: 'stage', stage: name, lifecycle, ts })

describe('planStageOf', () => {
  it('is detailed when the trace opened a detailed window or the plan status says detailed/approved', () => {
    expect(planStageOf({ traceRecords: [stage('detailed', 'open', END)], planStatus: null })).toBe('detailed')
    expect(planStageOf({ traceRecords: [], planStatus: 'approved' })).toBe('detailed')
    expect(planStageOf({ traceRecords: [], planStatus: 'detailed' })).toBe('detailed')
  })

  it('is skeleton otherwise', () => {
    expect(planStageOf({ traceRecords: [stage('draft', 'open', END)], planStatus: 'skeleton-approved' })).toBe('skeleton')
    expect(planStageOf({ traceRecords: [], planStatus: null })).toBe('skeleton')
  })
})

describe('syntheticRound', () => {
  it('is round 1, open start, ending at the last stamp end, no decision and no minutes', () => {
    expect(syntheticRound({ endedAt: END, stage: 'skeleton' })).toEqual({
      n: 1, start: null, end: END, gate: { openedAt: END, closedAt: END, status: null }, stage: 'skeleton',
      decision: null, reason: null, minutes: null, stageWindows: [],
    })
  })
})

describe('syntheticPlanRecord', () => {
  const record = syntheticPlanRecord({ folder: 'BCVE-11350', stage: 'detailed', endedAt: END, facts: { cases: 12, questions: 0, hasModel: false }, evidence: ['receipts/'] })

  it('is a valid plan_round r1 through buildPlanRoundRecord', () => {
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record).toMatchObject({
      skill: 'qa-test-plan', task_id: 'plan_round:BCVE-11350:r1', task_type: 'plan_round', run_id: 'BCVE-11350',
      agent_verdict: 'detailed', reference_verdict: null, human_intervention_minutes: 0, recorded_at: END,
      harness_version: 'unknown', round_id: 'BCVE-11350@plan-r1', evidence: ['receipts/'],
    })
  })

  it('marks the round synthetic, with no gate clock and no owner minutes reported (decision 7)', () => {
    expect(record.context).toMatchObject({ synthetic_round: 1, gate_wall_seconds: null, owner_minutes_reported: 0, cases: 12, jira_key: 'BCVE-11350' })
  })

  it('prices a transcript-sourced folder from its sessions inside the round', () => {
    const entry = { ts: '2026-11-18T09:00:00.000Z', model: 'claude-opus-5-5', input: 1000, output: 100, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 }
    const session = { sessionId: 's1', runtime: 'claude', startedAt: '2026-11-18T08:00:00.000Z', endedAt: END, usage: { main: [entry], subagents: [], active: null } }
    const priced = syntheticPlanRecord({ folder: 'BCVE-11350', stage: 'skeleton', endedAt: END, sessions: [session] })
    expect(validateTaskMetrics(priced)).toEqual([])
    expect([priced.llm_cost_source, priced.attempts.length, priced.llm_cost_usd > 0]).toEqual(['transcript', 1, true])
  })
})

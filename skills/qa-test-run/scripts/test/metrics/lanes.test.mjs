// laneOf / laneStepsOf: qa-test-run lane subagents → lane-<n> record steps, priced like costSessionUsage.
import { describe, expect, it } from 'vitest'
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { laneOf, laneStepsOf } from '../../lib/metrics/lanes.mjs'

const T = (s) => `2026-11-26T${s}.000Z`
const OPUS = 'claude-opus-5-5'
const entry = (s, input, output = 0) => ({ ts: T(s), model: OPUS, input, output, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const usd = (entries) => costRow(entries, LLM_RATE_AUTHORITY).usd

describe('laneOf', () => {
  it('reads the lane number from the lane account name', () => {
    expect(laneOf('You are lane 2. Sign in as QA_LANE_2 (env QA_LANE_2_USER).')).toBe(2)
    expect(laneOf('Use QA_LANE_11_USER for the login.')).toBe(11)
  })

  it('is null when no lane is named', () => {
    expect(laneOf('Summarise the findings.')).toBeNull()
    expect(laneOf(undefined)).toBeNull()
  })

  it('is null when the text names two different lanes (ambiguous)', () => {
    expect(laneOf('Lane QA_LANE_1 hands off to QA_LANE_2_USER.')).toBeNull()
  })

  it('does not match a longer identifier', () => {
    expect(laneOf('XQA_LANE_3 or QA_LANE_3X')).toBeNull()
  })
})

describe('laneStepsOf', () => {
  it('merges subagents of one lane into one lane-<n> step, in numeric lane order', () => {
    const a = [entry('10:00:00', 1000)]
    const b = [entry('10:05:00', 2000)]
    const c = [entry('10:06:00', 4000, 100)]
    const subagents = [
      { task: 'QA_LANE_10 runs TC-09', usage: c, active: [{ ts: T('10:06:00'), ms: 4000 }] },
      { task: 'QA_LANE_2 runs TC-01', usage: a, active: [{ ts: T('10:00:00'), ms: 1000 }] },
      { task: 'QA_LANE_2_USER resumes TC-02', usage: b, active: [{ ts: T('10:05:00'), ms: 2500 }] },
    ]
    const steps = laneStepsOf({ subagents })
    expect(steps.map((s) => s.name)).toEqual(['lane-2', 'lane-10'])
    expect(steps[0]).toEqual({
      name: 'lane-2', group: 'lane', llm_cost_usd: usd([...a, ...b]), tokens: 3000,
      ai_seconds: 4, wall_seconds: null, machine_seconds: null,
    })
    expect(steps[1].llm_cost_usd).toBe(usd(c))
    expect(steps[1].tokens).toBe(4100)
  })

  it('puts subagents with no lane (or an ambiguous one) into one subagents step', () => {
    const subagents = [
      { task: 'QA_LANE_1 runs TC-01', usage: [entry('10:00:00', 10)], active: null },
      { task: 'Draft the defect list', usage: [entry('10:01:00', 20)], active: null },
      { task: 'QA_LANE_1 and QA_LANE_2 compare notes', usage: [entry('10:02:00', 40)], active: null },
    ]
    const steps = laneStepsOf({ subagents })
    expect(steps.map((s) => [s.name, s.group, s.tokens])).toEqual([['lane-1', 'lane', 10], ['subagents', 'subagent', 60]])
    expect(steps[1].ai_seconds).toBeNull()
  })

  it('is empty when there are no subagents', () => {
    expect(laneStepsOf({ subagents: [] })).toEqual([])
  })

  it('leaves usd null for an unpriced model (unknown is never 0)', () => {
    const subagents = [{ task: 'QA_LANE_1', usage: [{ ...entry('10:00:00', 10), model: 'mystery-model' }], active: null }]
    expect(laneStepsOf({ subagents })[0].llm_cost_usd).toBeNull()
  })

  it('does not mutate its input', () => {
    const subagents = Object.freeze([Object.freeze({ task: 'QA_LANE_1', usage: Object.freeze([entry('10:00:00', 1)]), active: null })])
    expect(() => laneStepsOf({ subagents })).not.toThrow()
  })
})

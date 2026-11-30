import { describe, it, expect } from 'vitest'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { batchRestUsage, batchWindowOf, buildBatchRecord, firstRunOf, subagentOwners } from '../../lib/verify/batchRecord.mjs'

const T = (s) => `2026-11-21T${s}.000Z`
const ms = (s) => Date.parse(T(s))
const OPUS = 'claude-opus-5-5'
const entry = (s, input) => ({ ts: T(s), model: OPUS, input, output: 0, cacheRead: 0, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })

const runs = [
  { id: '/o/defect-verify/BCVE-2/r', windows: [{ start: ms('10:10:00'), end: ms('10:20:00') }] },
  { id: '/o/defect-verify/BCVE-1/r', windows: [{ start: ms('10:00:00'), end: ms('10:10:00') }] },
  { id: '/o/defect-verify/BCVE-3/r', windows: [] },
]

describe('subagentOwners', () => {
  it('names, per subagent, the run whose own view says the subagent names it', () => {
    const views = {
      [runs[0].id]: { subagents: [{ namesThisRun: false }, { namesThisRun: true }, { namesThisRun: false }] },
      [runs[1].id]: { subagents: [{ namesThisRun: true }, { namesThisRun: false }, { namesThisRun: false }] },
      [runs[2].id]: { subagents: [{ namesThisRun: false }, { namesThisRun: false }, { namesThisRun: false }] },
    }
    expect(subagentOwners(views, runs)).toEqual([runs[1].id, runs[0].id, null])
  })
})

describe('batchRestUsage', () => {
  it('keeps main entries outside every run window and subagents with no owner or an owner with no trace', () => {
    const main = [entry('10:05:00', 1), entry('10:15:00', 2), entry('10:45:00', 4)]
    const subagents = [{ usage: [entry('10:06:00', 8)] }, { usage: [entry('10:07:00', 16)] }, { usage: [entry('10:08:00', 32)] }]
    const owners = [runs[1].id, runs[2].id, null]
    const rest = batchRestUsage({ main, subagents, owners, runs })
    expect(rest.main.map((e) => e.input)).toEqual([4])
    expect(rest.subagents.flatMap((s) => s.usage.map((e) => e.input))).toEqual([16, 32])
  })
})

describe('batchRestUsage when a run\'s own record reads another session (a run closed by a forked session)', () => {
  it('what that run\'s windows and subagents would claim stays in the rest, so the session is counted once', () => {
    const main = [entry('10:05:00', 1), entry('10:15:00', 2), entry('10:45:00', 4)]
    const subagents = [{ usage: [entry('10:06:00', 8)] }, { usage: [entry('10:16:00', 16)] }]
    const owners = [runs[1].id, runs[0].id]
    const pricedHere = new Set([runs[0].id])
    const rest = batchRestUsage({ main, subagents, owners, runs, pricedHere })
    expect(rest.main.map((e) => e.input)).toEqual([1, 4])
    expect(rest.subagents.flatMap((s) => s.usage.map((e) => e.input))).toEqual([8])
  })
})

describe('batchWindowOf', () => {
  it('spans every batch run\'s stamp window, whichever run ends last', () => {
    const views = [
      { startedAt: T('10:10:00'), endedAt: T('10:20:00') },
      { startedAt: T('10:00:00'), endedAt: null },
      { startedAt: null, endedAt: T('10:40:00') },
    ]
    expect(batchWindowOf(views)).toEqual({ startedAt: T('10:00:00'), endedAt: T('10:40:00') })
    expect(batchWindowOf([...views].reverse())).toEqual({ startedAt: T('10:00:00'), endedAt: T('10:40:00') })
  })

  it('is null at an end no run recorded', () => {
    expect(batchWindowOf([{ startedAt: null, endedAt: null }])).toEqual({ startedAt: null, endedAt: null })
  })
})

describe('firstRunOf', () => {
  it('is the run whose trace began first; a run with no trace comes last; ties go by path', () => {
    expect(firstRunOf(runs)).toBe(runs[1].id)
  })
})

describe('buildBatchRecord', () => {
  const base = {
    sessionId: 's-1', runDirs: runs.map((r) => r.id), firstRunName: 'r',
    window: { startedAt: T('10:00:00'), endedAt: T('11:00:00') }, harnessVersion: '3.2.0', recordedAt: T('11:00:10'), evidence: ['trace.jsonl'],
  }
  it('is a valid verdictless verify_batch record holding the remainder cost', () => {
    const cost = { transcriptFound: true, ...costSessionUsage({ main: [entry('10:45:00', 4000)], subagents: [] }) }
    const record = buildBatchRecord({ ...base, cost })
    expect(record).toMatchObject({ task_type: 'verify_batch', agent_verdict: null, task_id: 'verify_batch:s-1', llm_cost_source: 'transcript', model: OPUS })
    expect(record.llm_cost_usd).toBeCloseTo(cost.usd, 12)
    expect(record.context).toEqual({ batch_runs: 'BCVE-2/r;BCVE-1/r;BCVE-3/r', batch_size: 3, session_id: 's-1' })
    expect(record.elapsed_seconds).toBe(0)
    expect(validateTaskMetrics(record)).toEqual([])
  })
  it('is unavailable when the session could not be priced', () => {
    const record = buildBatchRecord({ ...base, cost: { transcriptFound: false, reason: 'codex session' } })
    expect(record).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null, model: 'unknown' })
    expect(validateTaskMetrics(record)).toEqual([])
  })
  it('holds the batch-round owner minutes and their per-activity context keys', () => {
    const record = buildBatchRecord({ ...base, cost: { transcriptFound: false, reason: 'x' }, humanMinutes: 5, effortContext: { human_minutes_approve_cases: 5 } })
    expect(record.human_intervention_minutes).toBe(5)
    expect(record.context).toMatchObject({ batch_size: 3, human_minutes_approve_cases: 5 })
    expect(validateTaskMetrics(record)).toEqual([])
  })
  it('defaults to 0 owner minutes', () => {
    expect(buildBatchRecord({ ...base, cost: { transcriptFound: false, reason: 'x' } }).human_intervention_minutes).toBe(0)
  })
})

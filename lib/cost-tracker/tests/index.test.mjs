import { describe, it, expect } from 'vitest'
import { buildStartEvent, buildEndEvent, aggregateEvents, sumActiveObjectMs, sumActiveSpawnMs } from '../index.mjs'

describe('cost-tracker events', () => {
  it('buildStartEvent returns a start row with stage/attempt/timestamp', () => {
    const e = buildStartEvent({ stage: 'test_plan', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' })
    expect(e).toEqual({
      kind: 'start', stage: 'test_plan', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z',
    })
  })

  it('buildEndEvent returns an end row with same shape plus kind=end', () => {
    const e = buildEndEvent({ stage: 'test_plan', attempt: 1, timestamp: '2026-04-18T00:01:00.000Z' })
    expect(e).toEqual({
      kind: 'end', stage: 'test_plan', attempt: 1, timestamp: '2026-04-18T00:01:00.000Z',
    })
  })
})

describe('cost-tracker aggregateEvents', () => {
  const events = [
    { kind: 'start', stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
    { kind: 'end',   stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' },
    { kind: 'start', stage: 'plan', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' },
    { kind: 'end',   stage: 'plan', attempt: 1, timestamp: '2026-04-18T00:00:40.000Z' },
  ]

  it('returns one row per (stage,attempt) with duration_ms', () => {
    const report = aggregateEvents({ runId: 'R1', events, usageReports: [] })
    expect(report.run_id).toBe('R1')
    expect(report.stages).toHaveLength(2)
    expect(report.stages[0]).toMatchObject({ stage: 'dep', attempt: 1, duration_ms: 10000 })
    expect(report.stages[1]).toMatchObject({ stage: 'plan', attempt: 1, duration_ms: 30000 })
  })

  it('totals wall-clock as end-of-last-stage minus start-of-first-stage', () => {
    const report = aggregateEvents({ runId: 'R1', events, usageReports: [] })
    expect(report.totals.duration_ms).toBe(40000)
    expect(report.started_at).toBe('2026-04-18T00:00:00.000Z')
    expect(report.ended_at).toBe('2026-04-18T00:00:40.000Z')
  })

  it('merges usageReports by (stage,attempt) and tallies totals', () => {
    const report = aggregateEvents({
      runId: 'R1', events,
      usageReports: [
        { stage: 'dep',  attempt: 1, tokens: { input: 100, output: 50, cache_read: 0, cache_creation: 0 }, source: 'usage.json' },
        { stage: 'plan', attempt: 1, tokens: { input: 200, output: 80, cache_read: 40, cache_creation: 0 }, source: 'block' },
      ],
    })
    expect(report.stages[0].tokens.input).toBe(100)
    expect(report.stages[0].tokens_source).toBe('usage.json')
    expect(report.stages[1].tokens_source).toBe('block')
    expect(report.totals.input_tokens).toBe(300)
    expect(report.totals.output_tokens).toBe(130)
    expect(report.totals.cache_read_tokens).toBe(40)
    expect(report.totals.tokens_covered_stages).toBe(2)
    expect(report.totals.tokens_missing_stages).toBe(0)
  })

  it('marks stages without usage as tokens_source=not_reported', () => {
    const report = aggregateEvents({ runId: 'R1', events, usageReports: [] })
    expect(report.stages[0].tokens_source).toBe('not_reported')
    expect(report.totals.tokens_covered_stages).toBe(0)
    expect(report.totals.tokens_missing_stages).toBe(2)
  })

  it('uses run_usage totals without turning stage rows into covered stages', () => {
    const runUsage = {
      source: 'usage.json',
      tokens: { input: 333, output: 111, cache_read: 0, cache_creation: 0 },
    }

    const report = aggregateEvents({
      runId: 'RUN-1',
      events,
      usageReports: [],
      runUsage,
    })

    expect(report.run_usage).toEqual(runUsage)
    expect(report.stages.map((stage) => stage.tokens_source)).toEqual([
      'not_reported',
      'not_reported',
    ])
    expect(report.totals).toMatchObject({
      input_tokens: 333,
      output_tokens: 111,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
      total_tokens: 444,
      tokens_covered_stages: 0,
      tokens_missing_stages: 2,
    })
  })

  it('defaults run_usage totals to zero when the tokens object is absent', () => {
    const report = aggregateEvents({
      runId: 'RUN-1',
      events,
      usageReports: [],
      runUsage: { source: 'usage.json' },
    })

    expect(report.totals).toMatchObject({
      input_tokens: 0,
      output_tokens: 0,
      cache_read_tokens: 0,
      cache_creation_tokens: 0,
      total_tokens: 0,
    })
  })

  it('uses usage-report duration_ms and timing_source for execution::scenario-01 when events are absent', () => {
    const usageReports = [{
      stage: 'execution::scenario-01',
      attempt: 1,
      tokens: { input: 6170, output: 2082, cache_read: 0, cache_creation: 0 },
      source: 'estimated_chars_div_4',
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
    }]
    const report = aggregateEvents({ runId: 'BCIN-9446', events: [], usageReports })
    expect(report.stages).toHaveLength(1)
    expect(report.stages[0]).toMatchObject({
      stage: 'execution::scenario-01',
      attempt: 1,
      started_at: null,
      ended_at: null,
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
      tokens_source: 'estimated_chars_div_4',
    })
    expect(report.stages[0].duration_ms).not.toBe(0)
  })

  it('prefers event-span duration over usage-report duration_ms when both exist', () => {
    const events = [
      { kind: 'start', stage: 'execution::scenario-01', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end', stage: 'execution::scenario-01', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' },
    ]
    const usageReports = [{
      stage: 'execution::scenario-01',
      attempt: 1,
      tokens: { input: 1, output: 1, cache_read: 0, cache_creation: 0 },
      source: 'estimated_chars_div_4',
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
    }]
    const report = aggregateEvents({ runId: 'R1', events, usageReports })
    expect(report.stages[0].duration_ms).toBe(10000)
    expect(report.stages[0].timing_source).toBeUndefined()
  })

  it('leaves usage-only duration unknown when the report has no timing', () => {
    const usageReports = [{
      stage: 'phase1::jira',
      attempt: 1,
      tokens: { input: 50, output: 60, cache_read: 0, cache_creation: 0 },
      source: 'block',
    }]
    const report = aggregateEvents({ runId: 'R1', events: [], usageReports })
    expect(report.stages[0].duration_ms).toBeNull()
    expect(report.stages[0].timing_source).toBe('unavailable')
  })

  it('includes usage-only stages whose events landed on a parent phase key', () => {
    // e.g. shell emits phase1 start/end, sub-agents (phase1::jira, phase1::confluence)
    // write ## Usage blocks — the sub-agent tokens must still appear in the report
    const parentEvents = [
      { kind: 'start', stage: 'phase1', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',   stage: 'phase1', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' },
    ]
    const subUsage = [
      { stage: 'phase1::jira',       attempt: 1, tokens: { input: 50, output: 60, cache_read: 0, cache_creation: 0 }, source: 'block' },
      { stage: 'phase1::confluence', attempt: 1, tokens: { input: 30, output: 40, cache_read: 0, cache_creation: 0 }, source: 'block' },
    ]
    const report = aggregateEvents({ runId: 'R1', events: parentEvents, usageReports: subUsage })
    const subRows = report.stages.filter(s => s.stage.startsWith('phase1::'))
    expect(subRows).toHaveLength(2)
    expect(subRows.every(s => s.tokens_source === 'block')).toBe(true)
    expect(report.totals.input_tokens).toBe(80)
    expect(report.totals.output_tokens).toBe(100)
  })

  it('does not inject a usage-only row for a top-level stage with no start event', () => {
    const events = [
      { kind: 'start', stage: 'phase_v5_refactor', attempt: 1, timestamp: '2026-08-30T07:00:00.000Z' },
      { kind: 'end', stage: 'phase_v5_refactor', attempt: 1, timestamp: '2026-08-30T07:10:00.000Z' },
    ]
    const usageReports = [
      {
        stage: 'phase_v5_refactor', attempt: 1,
        tokens: { input: 100, output: 200, cache_read: 0, cache_creation: 0 }, source: 'estimated',
      },
      {
        stage: 'phase4b', attempt: 1,
        tokens: { input: 0, output: 20831, cache_read: 0, cache_creation: 0 }, source: 'estimated',
      },
    ]
    const report = aggregateEvents({ runId: 'BCIN-9016', events, usageReports })
    expect(report.stages.map((stage) => stage.stage)).toEqual(['phase_v5_refactor'])
    expect(report.stages.find((stage) => stage.stage === 'phase4b')).toBeUndefined()
  })

  it('dedupes duplicate end events for resume scenarios', () => {
    const evs = [
      { kind: 'start', stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',   stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' },
      { kind: 'end',   stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:15.000Z' },
    ]
    const report = aggregateEvents({ runId: 'R1', events: evs, usageReports: [] })
    expect(report.stages).toHaveLength(1)
    expect(report.stages[0].duration_ms).toBe(10000)
  })

  it('prefers the successful retry over an earlier fail on the same attempt', () => {
    const events = [
      { kind: 'start', stage: 'phase2_5', attempt: 1, timestamp: '2026-08-30T06:22:22.586Z' },
      {
        kind: 'end', stage: 'phase2_5', attempt: 1, timestamp: '2026-08-30T06:22:22.832Z',
        lifecycle: 'fail', status: 'error', error: 'HALT_ROUTING_UNCONFIRMED',
      },
      { kind: 'start', stage: 'phase2_5', attempt: 1, timestamp: '2026-08-30T06:24:31.605Z' },
      { kind: 'end', stage: 'phase2_5', attempt: 1, timestamp: '2026-08-30T06:41:07.740Z', lifecycle: 'close' },
    ]
    const report = aggregateEvents({ runId: 'BCIN-9016', events, usageReports: [] })
    const row = report.stages.find((stage) => stage.stage === 'phase2_5')
    expect(row).toMatchObject({
      stage: 'phase2_5',
      attempt: 1,
      started_at: '2026-08-30T06:24:31.605Z',
      ended_at: '2026-08-30T06:41:07.740Z',
      duration_ms: 996135,
    })
    expect(row).not.toHaveProperty('status')
    expect(row).not.toHaveProperty('error')
  })

  it('keeps the last fail segment when a retry on the same attempt also fails', () => {
    const events = [
      { kind: 'start', stage: 'phase0', attempt: 1, timestamp: '2026-08-30T05:54:47.776Z' },
      {
        kind: 'end', stage: 'phase0', attempt: 1, timestamp: '2026-08-30T05:54:47.908Z',
        lifecycle: 'fail', status: 'error', error: 'jszip',
      },
      { kind: 'start', stage: 'phase0', attempt: 1, timestamp: '2026-08-30T05:55:40.014Z' },
      {
        kind: 'end', stage: 'phase0', attempt: 1, timestamp: '2026-08-30T06:03:40.945Z',
        lifecycle: 'fail', status: 'error', error: 'confluence block',
      },
    ]
    const report = aggregateEvents({ runId: 'BCIN-9016', events, usageReports: [] })
    const row = report.stages.find((stage) => stage.stage === 'phase0')
    expect(row).toMatchObject({
      stage: 'phase0',
      attempt: 1,
      started_at: '2026-08-30T05:55:40.014Z',
      ended_at: '2026-08-30T06:03:40.945Z',
      duration_ms: 480931,
      status: 'error',
      error: 'confluence block',
    })
  })

  it('clamps negative stage and run durations to zero', () => {
    const evs = [
      { kind: 'start', stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:10.000Z' },
      { kind: 'end',   stage: 'dep', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
    ]

    const report = aggregateEvents({ runId: 'R1', events: evs, usageReports: [] })

    expect(report.stages[0].duration_ms).toBe(0)
    expect(report.duration_ms).toBe(0)
    expect(report.totals.duration_ms).toBe(0)
  })
})

describe('aggregateEvents — total_tokens support', () => {
  it('sums total_tokens from agent_usage reports into report totals', () => {
    const events = [
      { kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T10:00:00Z' },
      { kind: 'end',   stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T10:01:00Z' },
    ]
    const usageReports = [
      { stage: 'phase4a', attempt: 1, tokens: { total_tokens: 5000, tool_uses: 3, duration_ms: 60000 }, source: 'agent_usage' },
    ]
    const report = aggregateEvents({ runId: 'TEST', events, usageReports })
    expect(report.totals.total_tokens).toBe(5000)
    expect(report.totals.tokens_covered_stages).toBe(1)
  })

  it('sorts usage-only stages (null started_at) after timestamped stages', () => {
    const events = [
      { kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T10:00:00Z' },
      { kind: 'end',   stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T10:01:00Z' },
    ]
    const usageReports = [
      { stage: 'phase1::jira', attempt: 1, tokens: { total_tokens: 1000, tool_uses: 1, duration_ms: 5000 }, source: 'agent_usage' },
      { stage: 'phase4a',      attempt: 1, tokens: { total_tokens: 5000, tool_uses: 3, duration_ms: 60000 }, source: 'agent_usage' },
    ]
    const report = aggregateEvents({ runId: 'TEST', events, usageReports })
    expect(report.stages[0].stage).toBe('phase4a')  // timestamped first
    expect(report.stages[1].stage).toBe('phase1::jira')  // usage-only after
  })
})

// Cluster D: 'n/a' tokens_source must count as covered, not missing
describe("cost-tracker Cluster D: 'n/a' source counted as covered", () => {
  it("aggregate counts n/a source as covered, not missing", () => {
    const events = [
      { kind: 'start', stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',   stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:01.000Z' },
    ]
    const usageReports = [
      { stage: 'phase0', attempt: 1, tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 }, source: 'n/a' },
    ]
    const report = aggregateEvents({ runId: 'D1', events, usageReports })
    expect(report.totals.tokens_covered_stages).toBe(1)
    expect(report.totals.tokens_missing_stages).toBe(0)
  })

  it("'not_reported' source still counts as missing", () => {
    const events = [
      { kind: 'start', stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',   stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:01.000Z' },
    ]
    const report = aggregateEvents({ runId: 'D2', events, usageReports: [] })
    expect(report.totals.tokens_covered_stages).toBe(0)
    expect(report.totals.tokens_missing_stages).toBe(1)
  })
})

// Cluster G5/G6: phase4a breakdown attachment
describe('cost-tracker Cluster G: phase4a subcategory_breakdown attachment', () => {
  it('marks the Phase 4a parent as orchestration-only when shard usage rows carry the LLM cost', () => {
    const events = [
      { kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end', stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T00:00:30.000Z' },
    ]
    const usageReports = [{
      stage: 'phase4a::shard::grid', attempt: 1, source: 'estimated',
      tokens: { input: 100, output: 50, cache_read: 0, cache_creation: 0 },
    }]
    const report = aggregateEvents({ runId: 'G0', events, usageReports })
    expect(report.stages.find(({ stage }) => stage === 'phase4a').tokens_source).toBe('n/a')
    expect(report.totals.total_tokens).toBe(150)
  })

  it("attaches breakdown to phase4a stage row when provided", () => {
    const events = [
      { kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',   stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T00:00:30.000Z' },
    ]
    const breakdown = [{ subcategory: 'login', scenario_count: 3, estimated_duration_ms: 30000 }]
    const report = aggregateEvents({ runId: 'G1', events, usageReports: [], phase4aBreakdown: breakdown })
    expect(report.stages[0].subcategory_breakdown).toEqual(breakdown)
  })

  it("does not attach breakdown to non-phase4a rows", () => {
    const events = [
      { kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',   stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T00:00:30.000Z' },
      { kind: 'start', stage: 'phase4b', attempt: 1, timestamp: '2026-04-18T00:01:00.000Z' },
      { kind: 'end',   stage: 'phase4b', attempt: 1, timestamp: '2026-04-18T00:01:30.000Z' },
    ]
    const breakdown = [{ subcategory: 'login', scenario_count: 3, estimated_duration_ms: 30000 }]
    const report = aggregateEvents({ runId: 'G2', events, usageReports: [], phase4aBreakdown: breakdown })
    const phase4b = report.stages.find(s => s.stage === 'phase4b')
    expect(phase4b.subcategory_breakdown).toBeUndefined()
  })

  it("omits subcategory_breakdown when phase4aBreakdown is null", () => {
    const events = [
      { kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',   stage: 'phase4a', attempt: 1, timestamp: '2026-04-18T00:00:30.000Z' },
    ]
    const report = aggregateEvents({ runId: 'G3', events, usageReports: [] })
    expect(report.stages[0].subcategory_breakdown).toBeUndefined()
  })
})
describe("cost-tracker Cluster D: 'nonllm' event maps to n/a source", () => {
  it("nonllm event yields tokens_source 'n/a' when no real usage report", () => {
    const events = [
      { kind: 'start',  stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',    stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:01.000Z' },
      { kind: 'nonllm', stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:01.000Z' },
    ]
    const report = aggregateEvents({ runId: 'D3', events, usageReports: [] })
    expect(report.stages[0].tokens_source).toBe('n/a')
    expect(report.totals.tokens_covered_stages).toBe(1)
    expect(report.totals.tokens_missing_stages).toBe(0)
  })

  it("real usage report takes precedence over nonllm event", () => {
    const events = [
      { kind: 'start',  stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',    stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:01.000Z' },
      { kind: 'nonllm', stage: 'phase0', attempt: 1, timestamp: '2026-04-18T00:00:01.000Z' },
    ]
    const usageReports = [
      { stage: 'phase0', attempt: 1, tokens: { input: 100, output: 50, cache_read: 0, cache_creation: 0 }, source: 'block' },
    ]
    const report = aggregateEvents({ runId: 'D4', events, usageReports })
    expect(report.stages[0].tokens_source).toBe('block')
    expect(report.stages[0].tokens.input).toBe(100)
  })

  it("nonllm event for phase2 and phase7 both count as covered", () => {
    const events = [
      { kind: 'start',  stage: 'phase2', attempt: 1, timestamp: '2026-04-18T00:00:00.000Z' },
      { kind: 'end',    stage: 'phase2', attempt: 1, timestamp: '2026-04-18T00:00:01.000Z' },
      { kind: 'nonllm', stage: 'phase2', attempt: 1, timestamp: '2026-04-18T00:00:01.000Z' },
      { kind: 'start',  stage: 'phase7', attempt: 1, timestamp: '2026-04-18T00:00:02.000Z' },
      { kind: 'end',    stage: 'phase7', attempt: 1, timestamp: '2026-04-18T00:00:03.000Z' },
      { kind: 'nonllm', stage: 'phase7', attempt: 1, timestamp: '2026-04-18T00:00:03.000Z' },
    ]
    const report = aggregateEvents({ runId: 'D5', events, usageReports: [] })
    expect(report.totals.tokens_covered_stages).toBe(2)
    expect(report.totals.tokens_missing_stages).toBe(0)
  })
})

// Cluster E: sumActiveObjectMs — pure helper for object_creation active build time
describe('sumActiveObjectMs', () => {
  it('returns 0 for empty events', () => {
    expect(sumActiveObjectMs([])).toEqual({ total_ms: 0, per_object: {} })
  })

  it('pairs a single object_start / object_end and sums the interval', () => {
    const events = [
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', timestamp: '2026-05-27T10:00:00.000Z' },
      { kind: 'object_end',   stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', status: 'created', timestamp: '2026-05-27T10:01:00.000Z' },
    ]
    const result = sumActiveObjectMs(events)
    expect(result.total_ms).toBe(60000)
    expect(result.per_object['Obj-A']).toBe(60000)
  })

  it('sums intervals across multiple objects independently', () => {
    const events = [
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', timestamp: '2026-05-27T10:00:00.000Z' },
      { kind: 'object_end',   stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', status: 'created', timestamp: '2026-05-27T10:01:00.000Z' },
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'Obj-B', object_name: 'Obj-B', timestamp: '2026-05-28T09:00:00.000Z' },
      { kind: 'object_end',   stage: 'object_creation', attempt: 1, id: 'Obj-B', object_name: 'Obj-B', status: 'created', timestamp: '2026-05-28T09:00:30.000Z' },
    ]
    const result = sumActiveObjectMs(events)
    expect(result.total_ms).toBe(90000) // 60000 + 30000
    expect(result.per_object['Obj-A']).toBe(60000)
    expect(result.per_object['Obj-B']).toBe(30000)
  })

  it('ignores unpaired object_start (no matching end) — no crash, no time counted', () => {
    const events = [
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', timestamp: '2026-05-27T10:00:00.000Z' },
    ]
    const result = sumActiveObjectMs(events)
    expect(result.total_ms).toBe(0)
    expect(result.per_object['Obj-A']).toBeUndefined()
  })

  it('duplicate object_start before an end counts BOTH segments (restart re-emits start)', () => {
    // executor crash+restart: start(10:00) → start(10:01) → end(10:02).
    // The first attempt (10:00→10:01) is real active time and must NOT be lost.
    const events = [
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', timestamp: '2026-05-27T10:00:00.000Z' },
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', timestamp: '2026-05-27T10:01:00.000Z' },
      { kind: 'object_end',   stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', status: 'created', timestamp: '2026-05-27T10:02:00.000Z' },
    ]
    const result = sumActiveObjectMs(events)
    expect(result.total_ms).toBe(120000) // 60000 (first segment) + 60000 (second segment)
    expect(result.per_object['Obj-A']).toBe(120000)
  })

  it('counts a same-ms (0-duration) object interval as 0, not skipped', () => {
    const events = [
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', timestamp: '2026-05-27T10:00:00.000Z' },
      { kind: 'object_end',   stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', status: 'created', timestamp: '2026-05-27T10:00:00.000Z' },
    ]
    const result = sumActiveObjectMs(events)
    expect(result.total_ms).toBe(0)
    expect(result.per_object['Obj-A']).toBe(0)
  })

  it('ignores non-object events (start/end/scenario_start/etc)', () => {
    const events = [
      { kind: 'start', stage: 'object_creation', attempt: 1, timestamp: '2026-05-27T10:00:00.000Z' },
      { kind: 'end',   stage: 'object_creation', attempt: 1, timestamp: '2026-05-27T18:00:00.000Z' },
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', timestamp: '2026-05-27T10:00:00.000Z' },
      { kind: 'object_end',   stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', status: 'created', timestamp: '2026-05-27T10:02:00.000Z' },
    ]
    const result = sumActiveObjectMs(events)
    expect(result.total_ms).toBe(120000) // only the 2-min object interval
    expect(Object.keys(result.per_object)).toEqual(['Obj-A'])
  })

  it('uses the id field to key pairing (handles cases where id and object_name differ)', () => {
    const events = [
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'page-1.1', object_name: 'Dashboard 1.1', timestamp: '2026-05-27T10:00:00.000Z' },
      { kind: 'object_end',   stage: 'object_creation', attempt: 1, id: 'page-1.1', object_name: 'Dashboard 1.1', status: 'created', timestamp: '2026-05-27T10:05:00.000Z' },
    ]
    const result = sumActiveObjectMs(events)
    expect(result.total_ms).toBe(300000) // 5 min
    expect(result.per_object['page-1.1']).toBe(300000)
  })
})

// Cluster E2: aggregateEvents attaches active_ms to object_creation stage
describe('aggregateEvents — object_creation active_ms', () => {
  it('attaches active_ms to the object_creation stage row', () => {
    const events = [
      { kind: 'start', stage: 'object_creation', attempt: 1, timestamp: '2026-05-27T00:00:00.000Z' },
      { kind: 'object_start', stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', timestamp: '2026-05-27T00:00:00.000Z' },
      { kind: 'object_end',   stage: 'object_creation', attempt: 1, id: 'Obj-A', object_name: 'Obj-A', status: 'created', timestamp: '2026-05-27T00:01:00.000Z' },
      { kind: 'end',   stage: 'object_creation', attempt: 1, timestamp: '2026-05-28T12:00:00.000Z' },
    ]
    const report = aggregateEvents({ runId: 'E1', events, usageReports: [] })
    const row = report.stages.find(s => s.stage === 'object_creation')
    expect(row).toBeDefined()
    // wall-clock span: 36 hours = 129,600,000 ms
    expect(row.duration_ms).toBe(129600000)
    // active build: only 1 minute
    expect(row.active_ms).toBe(60000)
  })

  it('does NOT attach active_ms to non-object_creation stages', () => {
    const events = [
      { kind: 'start', stage: 'test_plan', attempt: 1, timestamp: '2026-05-27T00:00:00.000Z' },
      { kind: 'end',   stage: 'test_plan', attempt: 1, timestamp: '2026-05-27T00:01:00.000Z' },
    ]
    const report = aggregateEvents({ runId: 'E2', events, usageReports: [] })
    const row = report.stages.find(s => s.stage === 'test_plan')
    expect(row.active_ms).toBeUndefined()
  })

  it('object_creation active_ms is 0 when no object_start/end events exist', () => {
    const events = [
      { kind: 'start', stage: 'object_creation', attempt: 1, timestamp: '2026-05-27T00:00:00.000Z' },
      { kind: 'end',   stage: 'object_creation', attempt: 1, timestamp: '2026-05-28T00:00:00.000Z' },
    ]
    const report = aggregateEvents({ runId: 'E3', events, usageReports: [] })
    const row = report.stages.find(s => s.stage === 'object_creation')
    expect(row.active_ms).toBe(0)
  })
})

// Phase 4c (B2 / item 3): sumActiveSpawnMs — pure helper generalizing active-time
// measurement to any single-spawn stage (paired spawn/agent_complete markers),
// not just object_creation's per-object pairing.
describe('sumActiveSpawnMs', () => {
  it('returns 0 for empty events', () => {
    expect(sumActiveSpawnMs([])).toEqual({ total_ms: 0, per_key: {} })
  })

  it('pairs a spawn / agent_complete event for the same (stage, attempt)', () => {
    const events = [
      { kind: 'spawn', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:20:17.430Z' },
      { kind: 'agent_complete', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:35:17.430Z' },
    ]
    const result = sumActiveSpawnMs(events)
    expect(result.total_ms).toBe(15 * 60 * 1000)
  })

  it('ignores an unpaired spawn (no matching agent_complete) — no crash, no time counted', () => {
    const events = [
      { kind: 'spawn', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:20:17.430Z' },
    ]
    expect(sumActiveSpawnMs(events).total_ms).toBe(0)
  })

  it('does not cross-pair spawn/agent_complete events from different attempts', () => {
    const events = [
      { kind: 'spawn', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:00:00.000Z' },
      { kind: 'spawn', stage: 'dependency_classification', attempt: 2, timestamp: '2026-07-21T09:00:00.000Z' },
      { kind: 'agent_complete', stage: 'dependency_classification', attempt: 2, timestamp: '2026-07-21T09:05:00.000Z' },
    ]
    const result = sumActiveSpawnMs(events)
    // Only attempt 2 closed (5 min) — attempt 1's dangling spawn contributes nothing.
    expect(result.total_ms).toBe(5 * 60 * 1000)
  })
})

// Phase 4c (B2 / item 3): aggregateEvents generalizes active_ms attachment beyond
// object_creation — any stage with its own spawn/agent_complete pair gets it too.
describe('aggregateEvents — generalized active_ms for single-spawn stages', () => {
  it('attaches active_ms to dependency_classification when spawn + agent_complete are both present', () => {
    const events = [
      { kind: 'start', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:20:17.430Z' },
      { kind: 'spawn', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:20:17.430Z' },
      { kind: 'agent_complete', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:35:17.430Z' },
      { kind: 'end', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T22:07:38.445Z' },
    ]
    const report = aggregateEvents({ runId: 'P4C-1', events, usageReports: [] })
    const row = report.stages.find((s) => s.stage === 'dependency_classification')
    // Wall-clock span includes the operator-idle gap; active_ms is just the agent's own window.
    expect(row.duration_ms).toBeGreaterThan(row.active_ms)
    expect(row.active_ms).toBe(15 * 60 * 1000)
  })

  it('does not attach active_ms to a stage with a spawn event but no agent_complete yet', () => {
    const events = [
      { kind: 'start', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:20:17.430Z' },
      { kind: 'spawn', stage: 'dependency_classification', attempt: 1, timestamp: '2026-07-21T08:20:17.430Z' },
    ]
    const report = aggregateEvents({ runId: 'P4C-2', events, usageReports: [] })
    const row = report.stages.find((s) => s.stage === 'dependency_classification')
    expect(row.active_ms).toBeUndefined()
  })
})

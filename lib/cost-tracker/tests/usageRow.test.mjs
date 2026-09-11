import { describe, it, expect } from 'vitest'
import { resolveStageTiming, buildStageRow } from '../usageRow.mjs'

describe('resolveStageTiming', () => {
  it('uses event span when start and end exist even if usage has duration_ms', () => {
    const timing = resolveStageTiming(
      { started_at: '2026-04-18T00:00:00.000Z', ended_at: '2026-04-18T00:00:10.000Z' },
      { duration_ms: 1304165, timing_source: 'orchestrator_envelope' },
    )
    expect(timing).toEqual({ duration_ms: 10000 })
  })

  it('uses usage duration_ms and copies timing_source when events are absent', () => {
    const timing = resolveStageTiming(
      { started_at: null, ended_at: null },
      { duration_ms: 1304165, timing_source: 'orchestrator_envelope' },
    )
    expect(timing).toEqual({
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
    })
  })

  it('leaves duration unknown when neither event span nor usage timing exists', () => {
    expect(resolveStageTiming({ started_at: null, ended_at: null }, {})).toEqual({
      duration_ms: null,
      timing_source: 'unavailable',
    })
  })
})

describe('buildStageRow', () => {
  it('attaches usage timing to a usage-only nested stage', () => {
    const row = buildStageRow(
      { stage: 'execution::scenario-01', attempt: 1 },
      {
        tokens: { input: 6170, output: 2082, cache_read: 0, cache_creation: 0 },
        source: 'estimated_chars_div_4',
        duration_ms: 1304165,
        timing_source: 'orchestrator_envelope',
      },
    )
    expect(row).toMatchObject({
      stage: 'execution::scenario-01',
      duration_ms: 1304165,
      timing_source: 'orchestrator_envelope',
      tokens_source: 'estimated_chars_div_4',
    })
  })
})

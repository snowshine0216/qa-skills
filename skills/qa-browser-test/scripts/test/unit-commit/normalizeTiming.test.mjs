import { describe, it, expect } from 'vitest'
import { normalizeTiming } from '../../lib/unit-commit/normalizeTiming.mjs'

describe('normalizeTiming — pass-through cases', () => {
  it('uses a positive orchestrator envelope when executor timestamps are absent', () => {
    const result = normalizeTiming({
      startedAt: null,
      completedAt: null,
      orchestratorStartedAt: '2026-08-02T12:28:11.000Z',
      orchestratorCompletedAt: '2026-08-02T12:41:45.000Z',
    })
    expect(result).toMatchObject({
      started_at: '2026-08-02T12:28:11.000Z',
      completed_at: '2026-08-02T12:41:45.000Z',
      timing_source: 'orchestrator_envelope',
      timing_anomaly: true,
    })
    expect(Date.parse(result.completed_at) - Date.parse(result.started_at)).toBeGreaterThan(0)
    expect(result.timing_anomaly_detail).toMatch(/executor timestamps are missing/i)
  })

  it('prefers a valid executor span over a valid orchestrator envelope', () => {
    const result = normalizeTiming({
      startedAt: '2026-08-02T12:30:00Z', completedAt: '2026-08-02T12:31:00Z',
      orchestratorStartedAt: '2026-08-02T12:28:00Z', orchestratorCompletedAt: '2026-08-02T12:32:00Z',
    })
    expect(result.timing_source).toBe('executor_span')
    expect(result.started_at).toBe('2026-08-02T12:30:00Z')
  })

  it('uses a prior attempt start with commit end when a resumed dispatch has no start event', () => {
    const result = normalizeTiming({
      startedAt: null, completedAt: null,
      orchestratorStartedAt: null, orchestratorCompletedAt: '2026-08-02T12:41:45Z',
      priorStartedAt: '2026-08-02T12:30:00Z',
    })
    expect(result.timing_source).toBe('prior_attempt_resume')
    expect(result.started_at).toBe('2026-08-02T12:30:00Z')
    expect(result.completed_at).toBe('2026-08-02T12:41:45Z')
  })

  it('returns values unchanged when both null', () => {
    const result = normalizeTiming({ startedAt: null, completedAt: null })
    expect(result.started_at).toBeNull()
    expect(result.completed_at).toBeNull()
    expect(result.timing_anomaly).toBe(false)
    expect(result.timing_source).toBe('unavailable')
  })

  it('returns values unchanged when startedAt is null', () => {
    const result = normalizeTiming({ startedAt: null, completedAt: '2026-06-09T10:00:00Z' })
    expect(result.started_at).toBeNull()
    expect(result.completed_at).toBe('2026-06-09T10:00:00Z')
    expect(result.timing_anomaly).toBe(false)
  })

  it('returns values unchanged when completedAt is null', () => {
    const result = normalizeTiming({ startedAt: '2026-06-09T08:00:00Z', completedAt: null })
    expect(result.started_at).toBe('2026-06-09T08:00:00Z')
    expect(result.completed_at).toBeNull()
    expect(result.timing_anomaly).toBe(false)
  })

  it('returns values unchanged when startedAt equals completedAt', () => {
    const result = normalizeTiming({
      startedAt: '2026-06-09T08:00:00Z',
      completedAt: '2026-06-09T08:00:00Z',
    })
    expect(result.started_at).toBe('2026-06-09T08:00:00Z')
    expect(result.completed_at).toBe('2026-06-09T08:00:00Z')
    expect(result.timing_anomaly).toBe(false)
  })

  it('returns values unchanged when startedAt < completedAt (normal case)', () => {
    const result = normalizeTiming({
      startedAt: '2026-06-09T08:00:00Z',
      completedAt: '2026-06-09T09:00:00Z',
    })
    expect(result.started_at).toBe('2026-06-09T08:00:00Z')
    expect(result.completed_at).toBe('2026-06-09T09:00:00Z')
    expect(result.timing_anomaly).toBe(false)
  })

  it('does not mutate the input object', () => {
    const input = { startedAt: '2026-06-09T09:00:00Z', completedAt: '2026-06-09T08:00:00Z' }
    normalizeTiming(input)
    expect(input.startedAt).toBe('2026-06-09T09:00:00Z')
    expect(input.completedAt).toBe('2026-06-09T08:00:00Z')
  })
})

describe('normalizeTiming — inversion cases', () => {
  it('sets timing_anomaly:true when startedAt > completedAt', () => {
    const result = normalizeTiming({
      startedAt: '2026-06-09T09:00:00Z',
      completedAt: '2026-06-09T08:00:00Z',
    })
    expect(result.timing_anomaly).toBe(true)
  })

  it('clamps startedAt to completedAt when no valid priorStartedAt', () => {
    const result = normalizeTiming({
      startedAt: '2026-06-09T09:00:00Z',
      completedAt: '2026-06-09T08:00:00Z',
    })
    expect(result.started_at).toBe('2026-06-09T08:00:00Z')
    expect(result.completed_at).toBe('2026-06-09T08:00:00Z')
  })

  it('uses priorStartedAt when it is <= completedAt (real-world re-open scenario)', () => {
    // scenario-001: startedAt=2026-06-09T08:48:00Z, completedAt=2026-06-09T01:00:00Z (inverted)
    // priorStartedAt=2026-06-09T00:30:00Z <= completedAt → use it
    const result = normalizeTiming({
      startedAt: '2026-06-09T08:48:00Z',
      completedAt: '2026-06-09T01:00:00Z',
      priorStartedAt: '2026-06-09T00:30:00Z',
    })
    expect(result.timing_anomaly).toBe(true)
    expect(result.started_at).toBe('2026-06-09T00:30:00Z')
    expect(result.completed_at).toBe('2026-06-09T01:00:00Z')
  })

  it('clamps to completedAt when priorStartedAt > completedAt (prior is also inverted)', () => {
    const result = normalizeTiming({
      startedAt: '2026-06-09T09:00:00Z',
      completedAt: '2026-06-09T08:00:00Z',
      priorStartedAt: '2026-06-09T10:00:00Z', // also after completedAt — invalid
    })
    expect(result.timing_anomaly).toBe(true)
    expect(result.started_at).toBe('2026-06-09T08:00:00Z')
    expect(result.completed_at).toBe('2026-06-09T08:00:00Z')
  })

  it('clamps to completedAt when priorStartedAt is null', () => {
    const result = normalizeTiming({
      startedAt: '2026-06-09T09:00:00Z',
      completedAt: '2026-06-09T08:00:00Z',
      priorStartedAt: null,
    })
    expect(result.timing_anomaly).toBe(true)
    expect(result.started_at).toBe('2026-06-09T08:00:00Z')
  })

  it('clamps to completedAt when priorStartedAt is undefined', () => {
    const result = normalizeTiming({
      startedAt: '2026-06-09T09:00:00Z',
      completedAt: '2026-06-09T08:00:00Z',
    })
    expect(result.timing_anomaly).toBe(true)
    expect(result.started_at).toBe('2026-06-09T08:00:00Z')
  })

  it('is deterministic — same inputs always produce same output', () => {
    const args = {
      startedAt: '2026-06-09T08:48:00Z',
      completedAt: '2026-06-09T01:00:00Z',
      priorStartedAt: '2026-06-09T00:30:00Z',
    }
    const r1 = normalizeTiming(args)
    const r2 = normalizeTiming(args)
    expect(r1).toEqual(r2)
  })
})

describe('normalizeTiming — unparseable timestamps', () => {
  it('flags timing_anomaly:true and preserves value when startedAt is unparseable', () => {
    const result = normalizeTiming({
      startedAt: 'not-a-date',
      completedAt: '2026-06-09T09:00:00Z',
    })
    expect(result.timing_anomaly).toBe(true)
    expect(result.started_at).toBe('not-a-date')   // preserved for debugging
    expect(result.completed_at).toBe('2026-06-09T09:00:00Z')
  })

  it('flags timing_anomaly:true and preserves value when completedAt is unparseable', () => {
    const result = normalizeTiming({
      startedAt: '2026-06-09T08:00:00Z',
      completedAt: 'garbage',
    })
    expect(result.timing_anomaly).toBe(true)
    expect(result.started_at).toBe('2026-06-09T08:00:00Z')
    expect(result.completed_at).toBe('garbage')
  })

  it('flags timing_anomaly:true when both timestamps are unparseable', () => {
    const result = normalizeTiming({ startedAt: 'null', completedAt: 'x' })
    expect(result.timing_anomaly).toBe(true)
    expect(result.started_at).toBe('null')
    expect(result.completed_at).toBe('x')
  })
})

describe('normalizeTiming — return shape', () => {
  it('always returns an object with started_at, completed_at, and timing_anomaly keys', () => {
    const keys = ['started_at', 'completed_at', 'timing_anomaly']
    for (const [startedAt, completedAt] of [
      [null, null],
      ['2026-06-09T08:00:00Z', '2026-06-09T09:00:00Z'],
      ['2026-06-09T09:00:00Z', '2026-06-09T08:00:00Z'],
    ]) {
      const r = normalizeTiming({ startedAt, completedAt })
      for (const k of keys) {
        expect(k in r, `key ${k} missing`).toBe(true)
      }
    }
  })
})

import { describe, it, expect } from 'vitest'
import { buildGateRecord, buildIoRecord, buildStageRecord, buildStepRecord } from '../events.mjs'
import { buildLlmDispatch, buildLlmCompletion } from '../llm.mjs'
import { STAGE_OUTCOMES, rollupStages } from '../stageRollup.mjs'

const PIPELINE = Object.freeze([
  { gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0 },
  { gate: 'phase_1_evidence_gathering', stage: 'phase1', index: 1 },
  { gate: 'phase_4c_compress', stage: 'phase4c', index: 2 },
])

const T0 = '2026-07-24T08:46:16.000Z'
const T1 = '2026-07-24T08:46:20.000Z'
const T2 = '2026-07-24T08:46:30.000Z'
const T3 = '2026-07-24T08:46:40.000Z'

const costOpen = (stage, attempt = 1, timestamp = T0) => ({ kind: 'start', stage, attempt, timestamp, lifecycle: 'open' })
const costEnd = (stage, lifecycle = 'close', attempt = 1, timestamp = T1) =>
  ({ kind: 'end', stage, attempt, timestamp, lifecycle })
const stage = (s, lifecycle, attempt = 1) => buildStageRecord({ stage: s, attempt, timestamp: T0, lifecycle })
const stageAt = (s, lifecycle, timestamp, attempt = 1) => buildStageRecord({ stage: s, attempt, timestamp, lifecycle })

const rowFor = (rollup, stageId) => rollup.find((entry) => entry.stage === stageId)

describe('rollupStages', () => {
  it('reserves a row for every pipeline phase, in pipeline order', () => {
    const rollup = rollupStages({ pipeline: PIPELINE, costEvents: [], traceRecords: [] })

    expect(rollup.map((entry) => entry.stage)).toEqual(['phase0', 'phase1', 'phase4c'])
    expect(rollup.every((entry) => STAGE_OUTCOMES.includes(entry.outcome))).toBe(true)
  })

  // Every phase renders whether or not it ran. phase4c is skipped on every
  // legacy-drafting-mode run — that is data, and a blank row would read as an
  // omission in the instrumentation instead.
  it('renders a phase with no cost events as not_run, not as a failure', () => {
    const rollup = rollupStages({ pipeline: PIPELINE, costEvents: [costOpen('phase0')], traceRecords: [] })

    expect(rowFor(rollup, 'phase4c')).toMatchObject({ outcome: 'not_run', ran: false, attempts: [] })
  })

  it('takes the outcome from the cost tracker end lifecycle', () => {
    const cases = [['close', 'closed'], ['fail', 'failed'], ['skip', 'skipped']]

    for (const [lifecycle, outcome] of cases) {
      const rollup = rollupStages({
        pipeline: PIPELINE,
        costEvents: [costOpen('phase0'), costEnd('phase0', lifecycle)],
        traceRecords: [stage('phase0', 'open'), stage('phase0', lifecycle)],
      })

      expect(rowFor(rollup, 'phase0').outcome, lifecycle).toBe(outcome)
    }
  })

  // The normal state of a spawning phase, not a crash.
  it('renders an open with no end as paused', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase1')],
      traceRecords: [stage('phase1', 'open'), buildStepRecord({
        stage: 'phase1', attempt: 1, timestamp: T0, name: 'spawn_pause', status: 'ok',
      })],
    })

    expect(rowFor(rollup, 'phase1')).toMatchObject({ outcome: 'paused', ran: true })
  })

  it('renders a stage the cost tracker saw and the trace never did as untraced', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE, costEvents: [costOpen('phase0'), costEnd('phase0')], traceRecords: [],
    })

    expect(rowFor(rollup, 'phase0')).toMatchObject({ outcome: 'untraced', ran: true })
    expect(rowFor(rollup, 'phase0').attempts[0].traced).toBe(false)
  })

  it('times each attempt from the cost tracker clock, which is the independent one', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0', 1, T0), costEnd('phase0', 'close', 1, T1)],
      traceRecords: [stage('phase0', 'open'), stage('phase0', 'close')],
    })

    expect(rollup[0].attempts[0]).toMatchObject({ opened_at: T0, ended_at: T1, duration_ms: 4000 })
  })

  it('fills a missing cost start from the trace lifecycle and names the timing source', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [costEnd('phase0', 'close', 1, T1)],
      traceRecords: [stageAt('phase0', 'open', T0), stageAt('phase0', 'close', T1)],
    })

    expect(rollup[0].attempts[0]).toMatchObject({
      opened_at: T0,
      ended_at: T1,
      duration_ms: 4000,
      timing_source: 'cost+trace_fallback',
    })
  })

  it('leaves duration null rather than zero when the attempt has not ended', () => {
    const rollup = rollupStages({ pipeline: PIPELINE, costEvents: [costOpen('phase1')], traceRecords: [] })

    expect(rowFor(rollup, 'phase1').attempts[0]).toMatchObject({ ended_at: null, duration_ms: null })
  })

  it('carries one entry per attempt, in attempt order, and reports the last as the stage outcome', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [
        costOpen('phase0', 2), costEnd('phase0', 'close', 2),
        costOpen('phase0', 1), costEnd('phase0', 'fail', 1),
      ],
      traceRecords: [stage('phase0', 'open', 1), stage('phase0', 'fail', 1),
        stage('phase0', 'open', 2), stage('phase0', 'close', 2)],
    })

    expect(rowFor(rollup, 'phase0').attempts.map((a) => a.attempt)).toEqual([1, 2])
    expect(rowFor(rollup, 'phase0').outcome).toBe('closed')
  })

  it('counts steps by status, and gates by verdict, per attempt', () => {
    const traceRecords = [
      stage('phase0', 'open'), stage('phase0', 'close'),
      buildStepRecord({ stage: 'phase0', attempt: 1, timestamp: T0, name: 'a', status: 'ok' }),
      buildStepRecord({ stage: 'phase0', attempt: 1, timestamp: T0, name: 'b', status: 'failed', reason: 'x: boom' }),
      buildStepRecord({ stage: 'phase0', attempt: 1, timestamp: T0, name: 'c', status: 'skipped', reason: 'y: nope' }),
      buildGateRecord({ stage: 'phase0', attempt: 1, timestamp: T0, gate: 'g1', verdict: 'pass' }),
      buildGateRecord({ stage: 'phase0', attempt: 1, timestamp: T0, gate: 'g2', verdict: 'fail', violations: ['v'] }),
    ]
    const rollup = rollupStages({
      pipeline: PIPELINE, costEvents: [costOpen('phase0'), costEnd('phase0')], traceRecords,
    })

    expect(rollup[0].attempts[0].steps).toEqual({ ok: 1, failed: 1, skipped: 1, halted: 0 })
    expect(rollup[0].attempts[0].gates).toEqual({ pass: 1, fail: 1, not_yet_evaluated: 0 })
  })

  it('counts declared io and llm calls per attempt, folding the two llm halves into one', () => {
    const call = { stage: 'phase0', attempt: 1, callId: 'phase0::1::a::o.md', agentId: 'a', outputPath: '/o.md' }
    const traceRecords = [
      stage('phase0', 'open'), stage('phase0', 'close'),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'in', path: '/i', declared: true, present: true }),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path: '/o', declared: true, present: false }),
      buildLlmDispatch({ ...call, timestamp: T0 }),
      buildLlmCompletion({ ...call, timestamp: T1 }),
      buildLlmDispatch({ ...call, callId: 'phase0::1::b::p.md', agentId: 'b', outputPath: '/p.md', timestamp: T0 }),
    ]
    const rollup = rollupStages({
      pipeline: PIPELINE, costEvents: [costOpen('phase0'), costEnd('phase0')], traceRecords,
    })

    expect(rollup[0].attempts[0].artifacts).toEqual({ declared_in: 1, declared_out: 1, missing_out: 1 })
    expect(rollup[0].attempts[0].llm_calls).toEqual({ total: 2, without_output: 1 })
  })

  it('counts each declared path once and treats a same-attempt relocation as present', () => {
    const source = '/run/context/review_delta.md'
    const destination = `${source}.rejected-ts`
    const traceRecords = [
      stage('phase0', 'open'), stage('phase0', 'close'),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path: source, declared: true, present: false }),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path: source, declared: true, present: false, relocatedTo: destination }),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T1, direction: 'out', path: source, declared: true, present: false }),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T1, direction: 'out', path: destination, declared: false, present: true }),
    ]
    const rollup = rollupStages({
      pipeline: PIPELINE, costEvents: [costOpen('phase0'), costEnd('phase0')], traceRecords,
    })

    expect(rollup[0].attempts[0].artifacts).toEqual({ declared_in: 0, declared_out: 1, missing_out: 0 })
  })

  it('reports the same canonical path missing when a later attempt loses it', () => {
    const source = '/run/context/review_delta.md'
    const destination = `${source}.rejected-ts`
    const traceRecords = [
      stage('phase0', 'open', 1), stage('phase0', 'close', 1),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path: source, declared: true, present: false, relocatedTo: destination }),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path: destination, declared: false, present: true }),
      stage('phase0', 'open', 2), stage('phase0', 'close', 2),
      buildIoRecord({ stage: 'phase0', attempt: 2, timestamp: T1, direction: 'out', path: source, declared: true, present: false }),
    ]
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [costOpen('phase0', 1), costEnd('phase0', 'close', 1), costOpen('phase0', 2), costEnd('phase0', 'close', 2)],
      traceRecords,
    })

    expect(rollup[0].attempts.map((row) => row.artifacts.missing_out)).toEqual([0, 1])
  })

  it('counts a relocation chain with a present terminal destination as satisfied', () => {
    const output = (path, extra = {}) => buildIoRecord({
      stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path,
      declared: path === '/run/a', present: false, ...extra,
    })
    const traceRecords = [
      stage('phase0', 'open'), stage('phase0', 'close'),
      output('/run/a', { relocatedTo: '/run/b' }),
      output('/run/b', { relocatedTo: '/run/c' }),
      output('/run/c', { present: true }),
    ]
    const rollup = rollupStages({
      pipeline: PIPELINE, costEvents: [costOpen('phase0'), costEnd('phase0')], traceRecords,
    })

    expect(rollup[0].attempts[0].artifacts).toEqual({ declared_in: 0, declared_out: 1, missing_out: 0 })
  })

  it('never attributes another stage attempt records to this one', () => {
    const traceRecords = [
      stage('phase0', 'open'), stage('phase0', 'close'),
      buildStepRecord({ stage: 'phase1', attempt: 1, timestamp: T0, name: 'other', status: 'ok' }),
    ]
    const rollup = rollupStages({
      pipeline: PIPELINE, costEvents: [costOpen('phase0'), costEnd('phase0')], traceRecords,
    })

    expect(rollup[0].attempts[0].steps).toEqual({ ok: 0, failed: 0, skipped: 0, halted: 0 })
  })

  it('survives malformed input without throwing', () => {
    expect(() => rollupStages({ pipeline: PIPELINE, costEvents: [null, 3], traceRecords: ['x', null] })).not.toThrow()
    expect(rollupStages()).toEqual([])
  })

  it('renders a trace-only open -> close as executed from the trace', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [],
      traceRecords: [stageAt('phase4c', 'open', T0), stageAt('phase4c', 'close', T1)],
    })

    expect(rowFor(rollup, 'phase4c')).toMatchObject({ ran: true, outcome: 'closed' })
    expect(rowFor(rollup, 'phase4c').attempts).toEqual([expect.objectContaining({
      attempt: 1,
      key: 'phase4c::1',
      outcome: 'closed',
      lifecycle_source: 'trace',
      timing_source: 'trace',
      opened_at: T0,
      ended_at: T1,
    })])
  })

  it('renders a trace-only open -> fail as failed from the trace', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [],
      traceRecords: [stageAt('phase4c', 'open', T0), stageAt('phase4c', 'fail', T1)],
    })

    expect(rowFor(rollup, 'phase4c')).toMatchObject({ ran: true, outcome: 'failed' })
    expect(rowFor(rollup, 'phase4c').attempts).toEqual([expect.objectContaining({
      attempt: 1,
      outcome: 'failed',
      lifecycle_source: 'trace',
    })])
  })

  it('renders a trace-only spawn pause as paused', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [],
      traceRecords: [stage('phase1', 'open')],
    })

    expect(rowFor(rollup, 'phase1')).toMatchObject({ ran: true, outcome: 'paused' })
    expect(rowFor(rollup, 'phase1').attempts).toEqual([expect.objectContaining({
      attempt: 1,
      outcome: 'paused',
      lifecycle_source: 'trace',
    })])
  })

  it('folds duplicate trace opens for one attempt into a single display row', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [],
      traceRecords: [stage('phase4c', 'open'), stage('phase4c', 'open'), stage('phase4c', 'close')],
    })

    expect(rowFor(rollup, 'phase4c').attempts).toHaveLength(1)
    expect(rowFor(rollup, 'phase4c').attempts[0]).toMatchObject({
      attempt: 1,
      outcome: 'closed',
      lifecycle_source: 'trace',
    })
  })

  it('folds cost start -> fail -> start -> close into one attempt whose last segment wins', () => {
    const costEvents = [
      costOpen('phase0', 1, T0),
      costEnd('phase0', 'fail', 1, T1),
      costOpen('phase0', 1, T2),
      costEnd('phase0', 'close', 1, T3),
    ]
    const costOnly = rollupStages({ pipeline: PIPELINE, costEvents, traceRecords: [] })

    expect(rowFor(costOnly, 'phase0').ran).toBe(true)
    expect(rowFor(costOnly, 'phase0').attempts).toHaveLength(1)
    expect(rowFor(costOnly, 'phase0').attempts[0]).toMatchObject({
      lifecycle_source: 'cost',
      ended_at: T3,
      opened_at: T0,
    })

    const withTrace = rollupStages({
      pipeline: PIPELINE,
      costEvents,
      traceRecords: [
        stageAt('phase0', 'open', T0),
        stageAt('phase0', 'fail', T1),
        stageAt('phase0', 'open', T2),
        stageAt('phase0', 'close', T3),
      ],
    })

    expect(rowFor(withTrace, 'phase0')).toMatchObject({ ran: true, outcome: 'closed' })
    expect(rowFor(withTrace, 'phase0').attempts).toEqual([expect.objectContaining({
      attempt: 1,
      outcome: 'closed',
      lifecycle_source: 'cost+trace',
      opened_at: T0,
      ended_at: T3,
    })])
  })

  it('clears a prior cost end timestamp when the same attempt starts again', () => {
    const rollup = rollupStages({
      pipeline: PIPELINE,
      costEvents: [
        costOpen('phase0', 1, T0),
        costEnd('phase0', 'fail', 1, T1),
        costOpen('phase0', 1, T2),
      ],
      traceRecords: [],
    })

    expect(rowFor(rollup, 'phase0').attempts).toHaveLength(1)
    expect(rowFor(rollup, 'phase0').attempts[0]).toMatchObject({
      lifecycle_source: 'cost',
      opened_at: T0,
      ended_at: null,
      duration_ms: null,
    })
  })
})

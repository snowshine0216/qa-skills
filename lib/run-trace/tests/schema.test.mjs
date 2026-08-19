// Trace schema — PURE. The contract every trace record is validated against.
//
// Two things are load-bearing here and both come from the plan:
//
//  1. The taxonomy is CLOSED at five kinds (decision 15). Adding a sixth later
//     is cheap; renaming one after data has accrued needs a migration, so the
//     set is pinned by a test rather than left to convention.
//  2. `unmeasurable` must carry a REASON. The dashboard renders a field with no
//     source as `unmeasurable` and the accumulated reasons form the visible
//     instrumentation-gap backlog — a blank reason turns that backlog back into
//     the silent absence this whole plan exists to remove.
import { describe, it, expect } from 'vitest'
import {
  TRACE_SCHEMA_VERSION,
  RECORD_KINDS,
  STAGE_LIFECYCLES,
  STEP_STATUSES,
  IO_DIRECTIONS,
  GATE_VERDICTS,
  unmeasurable,
  measured,
  isUnmeasurable,
  validateRecord,
} from '../schema.mjs'

const envelope = {
  schema_version: TRACE_SCHEMA_VERSION,
  ts: '2026-07-24T08:46:16.281Z',
  run_id: '20260724T084616Z-bd9fc994',
  stage: 'phase_0_runtime_setup',
  attempt: 1,
}

describe('schema constants', () => {
  // Decision 15 closed the taxonomy at five and said a SIXTH is cheap while a
  // RENAME after data accrues is not. `invocation` is that sixth: what a stage
  // was actually called with. It is a new kind rather than a widened `stage`
  // record because every existing reader parses `stage` rows, and adding a
  // field to a shape they already match is how a reader silently starts seeing
  // a different thing.
  it('pins the record taxonomy at exactly the six kinds now in use', () => {
    expect([...RECORD_KINDS].sort()).toEqual(['gate', 'invocation', 'io', 'llm', 'step', 'stage'].sort())
  })

  it('freezes the vocabularies so a caller cannot widen them at runtime', () => {
    expect(Object.isFrozen(RECORD_KINDS)).toBe(true)
    expect(Object.isFrozen(STAGE_LIFECYCLES)).toBe(true)
    expect(Object.isFrozen(STEP_STATUSES)).toBe(true)
    expect(Object.isFrozen(IO_DIRECTIONS)).toBe(true)
    expect(Object.isFrozen(GATE_VERDICTS)).toBe(true)
  })

  it('mirrors the cost-tracker lifecycle vocabulary so stage rows join on it', () => {
    expect([...STAGE_LIFECYCLES].sort()).toEqual(['close', 'fail', 'open', 'skip'])
  })

  it('carries a positive integer schema version', () => {
    expect(Number.isInteger(TRACE_SCHEMA_VERSION)).toBe(true)
    expect(TRACE_SCHEMA_VERSION).toBeGreaterThan(0)
  })
})

describe('unmeasurable / measured', () => {
  it('renders an unsourced field as null + measurable:false + the reason why', () => {
    expect(unmeasurable('manifest carries no agentName')).toEqual({
      value: null,
      measurable: false,
      reason: 'manifest carries no agentName',
    })
  })

  it('refuses a blank reason — an unexplained gap is the absence this plan removes', () => {
    expect(() => unmeasurable('')).toThrow(/reason/)
    expect(() => unmeasurable('   ')).toThrow(/reason/)
    expect(() => unmeasurable()).toThrow(/reason/)
  })

  it('distinguishes a measured null from an unmeasurable one', () => {
    // The confluence title case: the fetcher ran and produced null. That is a
    // FACT about the run, not a hole in the instrumentation.
    expect(measured(null)).toEqual({ value: null, measurable: true, reason: null })
    expect(isUnmeasurable(measured(null))).toBe(false)
    expect(isUnmeasurable(unmeasurable('never instrumented'))).toBe(true)
  })

  it('preserves a measured value untouched', () => {
    expect(measured(0)).toEqual({ value: 0, measurable: true, reason: null })
    expect(measured('sonnet')).toEqual({ value: 'sonnet', measurable: true, reason: null })
  })

  it('treats a plain value as neither shape', () => {
    expect(isUnmeasurable('sonnet')).toBe(false)
    expect(isUnmeasurable(null)).toBe(false)
    expect(isUnmeasurable(undefined)).toBe(false)
  })
})

describe('validateRecord', () => {
  const valid = {
    stage: { ...envelope, kind: 'stage', lifecycle: 'open' },
    step: { ...envelope, kind: 'step', name: 'fetch_confluence_title', status: 'ok', reason: null },
    io: { ...envelope, kind: 'io', direction: 'out', path: 'drafts/phase4a_output_r1.md' },
    llm: { ...envelope, kind: 'llm', call_id: 'phase4a::1', manifest_path: '.orch-phase4a-manifest.json' },
    gate: { ...envelope, kind: 'gate', gate: 'post_validation', verdict: 'pass', violations: [] },
    invocation: { ...envelope, kind: 'invocation', entry: 'runPhase.mjs phase1', params: {} },
  }

  it('accepts a well-formed record of every kind', () => {
    for (const [kind, record] of Object.entries(valid)) {
      expect(validateRecord(record), `${kind} should validate`).toEqual([])
    }
  })

  it('rejects an unknown kind rather than passing it through', () => {
    expect(validateRecord({ ...envelope, kind: 'scenario' })).toContainEqual(expect.stringMatching(/kind/))
  })

  it('rejects a record from a schema version this code does not understand', () => {
    expect(validateRecord({ ...valid.stage, schema_version: TRACE_SCHEMA_VERSION + 1 }))
      .toContainEqual(expect.stringMatching(/schema_version/))
    expect(validateRecord({ ...valid.stage, schema_version: undefined }))
      .toContainEqual(expect.stringMatching(/schema_version/))
  })

  it('requires a stage and a positive integer attempt on every kind', () => {
    expect(validateRecord({ ...valid.step, stage: '' })).toContainEqual(expect.stringMatching(/stage/))
    expect(validateRecord({ ...valid.step, attempt: 0 })).toContainEqual(expect.stringMatching(/attempt/))
    expect(validateRecord({ ...valid.step, attempt: 1.5 })).toContainEqual(expect.stringMatching(/attempt/))
  })

  it('requires an ISO-8601 ts — a trace ordered by a free-form string is not ordered', () => {
    expect(validateRecord({ ...valid.step, ts: '24/07/2026 08:46' })).toContainEqual(expect.stringMatching(/ts/))
    expect(validateRecord({ ...valid.step, ts: '' })).toContainEqual(expect.stringMatching(/ts/))
  })

  it('enforces the per-kind required fields', () => {
    expect(validateRecord({ ...valid.stage, lifecycle: 'started' })).toContainEqual(expect.stringMatching(/lifecycle/))
    expect(validateRecord({ ...valid.step, name: '' })).toContainEqual(expect.stringMatching(/name/))
    expect(validateRecord({ ...valid.step, status: 'done' })).toContainEqual(expect.stringMatching(/status/))
    expect(validateRecord({ ...valid.io, direction: 'sideways' })).toContainEqual(expect.stringMatching(/direction/))
    expect(validateRecord({ ...valid.io, path: '' })).toContainEqual(expect.stringMatching(/path/))
    expect(validateRecord({ ...valid.llm, call_id: '' })).toContainEqual(expect.stringMatching(/call_id/))
    expect(validateRecord({ ...valid.gate, verdict: 'maybe' })).toContainEqual(expect.stringMatching(/verdict/))
    expect(validateRecord({ ...valid.invocation, entry: '' })).toContainEqual(expect.stringMatching(/entry/))
  })

  // An invocation row exists to answer "what was this stage called with". A
  // params value that is an array, a string or null answers nothing while
  // looking like an answer, so the shape is checked rather than assumed —
  // `params: []` would render as an empty parameter table indistinguishable
  // from a stage that genuinely took none.
  it('requires invocation params to be a plain object, not a list or a scalar', () => {
    for (const params of [[], 'phase1', 42, null]) {
      expect(validateRecord({ ...valid.invocation, params }), JSON.stringify(params))
        .toContainEqual(expect.stringMatching(/params/))
    }
    expect(validateRecord({ ...valid.invocation, params: { feature_id: 'BCIN-8194' } })).toEqual([])
  })

  it('requires a reason on a failed or skipped step, and allows none on ok', () => {
    expect(validateRecord({ ...valid.step, status: 'failed', reason: null }))
      .toContainEqual(expect.stringMatching(/reason/))
    expect(validateRecord({ ...valid.step, status: 'skipped', reason: '' }))
      .toContainEqual(expect.stringMatching(/reason/))
    expect(validateRecord({ ...valid.step, status: 'failed', reason: 'HTTP 404 from confluence' })).toEqual([])
  })

  it('accepts halted with a reason and rejects halted without one', () => {
    expect(validateRecord({ ...valid.step, status: 'halted', reason: 'HALT_ROUTING_UNCONFIRMED' })).toEqual([])
    expect(validateRecord({ ...valid.step, status: 'halted', reason: null }))
      .toContainEqual(expect.stringMatching(/reason/))
    expect(validateRecord({ ...valid.step, status: 'halted', reason: '' }))
      .toContainEqual(expect.stringMatching(/reason/))
  })

  it('pins step statuses at ok, failed, skipped, and halted', () => {
    expect([...STEP_STATUSES]).toEqual(['ok', 'failed', 'skipped', 'halted'])
  })

  it('reports every problem at once rather than only the first', () => {
    const errors = validateRecord({ kind: 'nope', stage: '', attempt: -1 })
    expect(errors.length).toBeGreaterThan(3)
  })

  it('never throws on garbage — a malformed record must not break the run', () => {
    for (const garbage of [null, undefined, 'text', 42, []]) {
      expect(() => validateRecord(garbage)).not.toThrow()
      expect(validateRecord(garbage).length).toBeGreaterThan(0)
    }
  })
})

// Trace record builders — PURE. Input in, record out, no clock and no disk:
// the timestamp is a parameter exactly as it is in lib/cost-tracker/index.mjs's
// builders, which is what keeps these testable without freezing time.
//
// The single most important assertion in this file is the keyOf() join. The
// completeness gate (S6) takes its expectations from PHASE_ORDER x
// cost_events.jsonl and NEVER from trace.jsonl — a gate that asks the trace
// what the trace should contain cannot tell a lost write from a stage that
// never ran. That cross-check only works if both files agree on what a
// (stage, attempt) key is, so the trace builders normalize through the
// cost-tracker's own lifecycle module rather than reimplementing the rule.
import { describe, it, expect } from 'vitest'
import { keyOf, normalizeAttempt } from '../../cost-tracker/lifecycle.mjs'
import { TRACE_SCHEMA_VERSION, validateRecord, unmeasurable } from '../schema.mjs'
import {
  buildStageRecord,
  buildStepRecord,
  buildIoRecord,
  buildLlmRecord,
  buildGateRecord,
  buildInvocationRecord,
  recordKeyOf,
} from '../events.mjs'

const BASE = {
  runId: '20260724T084616Z-bd9fc994',
  stage: 'phase_4a_subcategory_draft',
  attempt: 2,
  timestamp: '2026-07-24T09:12:03.000Z',
}

describe('the shared envelope', () => {
  const built = [
    buildStageRecord({ ...BASE, lifecycle: 'open' }),
    buildStepRecord({ ...BASE, name: 'load_spine', status: 'ok' }),
    buildIoRecord({ ...BASE, direction: 'in', path: 'context/coverage_spine.json' }),
    buildLlmRecord({ ...BASE, callId: 'phase4a::2' }),
    buildGateRecord({ ...BASE, gate: 'post_validation', verdict: 'pass' }),
    buildInvocationRecord({ ...BASE, entry: 'runPhase.mjs phase4a', params: { feature_id: 'BCIN-8194' } }),
  ]

  it('stamps schema_version, ts, run_id, stage and attempt on every kind', () => {
    for (const record of built) {
      expect(record.schema_version).toBe(TRACE_SCHEMA_VERSION)
      expect(record.ts).toBe(BASE.timestamp)
      expect(record.run_id).toBe(BASE.runId)
      expect(record.stage).toBe(BASE.stage)
      expect(record.attempt).toBe(2)
    }
  })

  it('produces records that satisfy the schema it declares', () => {
    for (const record of built) expect(validateRecord(record)).toEqual([])
  })

  it('covers all six kinds exactly once', () => {
    expect(built.map((record) => record.kind).sort())
      .toEqual(['gate', 'invocation', 'io', 'llm', 'stage', 'step'])
  })
})

describe('stage/attempt keying joins cost_events.jsonl', () => {
  it('normalizes attempt through the cost-tracker rule, not a private copy', () => {
    for (const raw of [undefined, null, 0, '', 'abc', -3]) {
      expect(buildStageRecord({ ...BASE, attempt: raw, lifecycle: 'open' }).attempt)
        .toBe(normalizeAttempt(raw))
    }
    expect(buildStageRecord({ ...BASE, attempt: '3', lifecycle: 'open' }).attempt).toBe(3)
  })

  it('yields a key byte-identical to the cost tracker keyOf for the same pair', () => {
    const record = buildStepRecord({ ...BASE, name: 'load_spine', status: 'ok' })
    expect(recordKeyOf(record)).toBe(keyOf(BASE.stage, BASE.attempt))
    expect(recordKeyOf(record)).toBe('phase_4a_subcategory_draft::2')
  })
})

describe('buildStageRecord', () => {
  it('carries the lifecycle verb the cost tracker already uses', () => {
    expect(buildStageRecord({ ...BASE, lifecycle: 'open' }).lifecycle).toBe('open')
    expect(buildStageRecord({ ...BASE, lifecycle: 'skip', reason: 'drafting_mode: legacy' }))
      .toMatchObject({ lifecycle: 'skip', reason: 'drafting_mode: legacy' })
  })

  it('records the error text on a fail without letting it become the reason for a skip', () => {
    const failed = buildStageRecord({ ...BASE, lifecycle: 'fail', error: 'validator rejected round 2' })
    expect(failed.error).toBe('validator rejected round 2')
    expect(buildStageRecord({ ...BASE, lifecycle: 'open' }).error).toBeNull()
  })
})

describe('buildStepRecord', () => {
  it('records ok / failed / skipped with the reason that explains it', () => {
    expect(buildStepRecord({ ...BASE, name: 'fetch_title', status: 'ok' }))
      .toMatchObject({ name: 'fetch_title', status: 'ok', reason: null })
    expect(buildStepRecord({ ...BASE, name: 'fetch_title', status: 'failed', reason: 'res.ok false: HTTP 404' }))
      .toMatchObject({ status: 'failed', reason: 'res.ok false: HTTP 404' })
    expect(buildStepRecord({ ...BASE, name: 'fetch_title', status: 'skipped', reason: 'no seed_confluence_url' }))
      .toMatchObject({ status: 'skipped', reason: 'no seed_confluence_url' })
  })

  it('carries an optional duration without inventing one', () => {
    expect(buildStepRecord({ ...BASE, name: 'x', status: 'ok', durationMs: 42 }).duration_ms).toBe(42)
    expect(buildStepRecord({ ...BASE, name: 'x', status: 'ok' }).duration_ms).toBeNull()
  })
})

describe('buildIoRecord', () => {
  it('records direction, path, and whether the file a phase DECLARED actually landed', () => {
    expect(buildIoRecord({
      ...BASE,
      direction: 'out',
      path: 'drafts/phase4a_output_r2.md',
      sha256: 'a'.repeat(64),
      bytes: 1024,
      declared: true,
      present: true,
    })).toMatchObject({
      kind: 'io',
      direction: 'out',
      path: 'drafts/phase4a_output_r2.md',
      sha256: 'a'.repeat(64),
      bytes: 1024,
      declared: true,
      present: true,
    })
  })

  it('defaults an undeclared, unhashed artifact to nulls rather than to zero', () => {
    // bytes: 0 is a real empty file. bytes: null is "nobody looked". Collapsing
    // the two is how a missing artifact renders as a legitimately empty one.
    const record = buildIoRecord({ ...BASE, direction: 'in', path: 'context/x.json' })
    expect(record.sha256).toBeNull()
    expect(record.bytes).toBeNull()
    expect(record.declared).toBe(false)
  })
})

describe('buildLlmRecord', () => {
  it('joins the manifest / prompt / output triple that is unlinked on disk today', () => {
    const record = buildLlmRecord({
      ...BASE,
      callId: 'phase4a::2',
      agentId: 'phase4a',
      agentName: 'qa-spine-resolver',
      model: 'sonnet',
      modelSource: 'declared',
      runtime: 'codex',
      receiptRequired: true,
      manifestPath: '.orch-phase4a-manifest.json',
      promptPath: 'drafts/phase4a_output_r2.md.prompt.txt',
      outputPath: 'drafts/phase4a_output_r2.md',
      tokens: { input: 120, output: 4000 },
      tokenSource: 'reported',
    })
    expect(record).toMatchObject({
      kind: 'llm',
      call_id: 'phase4a::2',
      agent_id: 'phase4a',
      agent_name: 'qa-spine-resolver',
      model: 'sonnet',
      model_source: 'declared',
      runtime: 'codex',
      receipt_required: true,
      token_source: 'reported',
    })
    expect(record.tokens).toEqual({ input: 120, output: 4000 })
  })

  it('renders what node structurally cannot observe as unmeasurable WITH a reason', () => {
    // The LLM call happens outside node: node emits SPAWN_MANIFEST and exits.
    // stop_reason and internal retries are not hidden by a missing hook, they
    // are unobservable from this process, and the record has to say so.
    const record = buildLlmRecord({ ...BASE, callId: 'phase4a::2' })
    expect(record.stop_reason.measurable).toBe(false)
    expect(String(record.stop_reason.reason)).not.toBe('')
    expect(record.retry_count.measurable).toBe(false)
    expect(String(record.retry_count.reason)).not.toBe('')
  })

  it('accepts a caller-supplied unmeasurable for a field it could not source', () => {
    const record = buildLlmRecord({
      ...BASE,
      callId: 'phase4a::2',
      model: unmeasurable('model inherited from session; manifest carries no agentName'),
    })
    expect(record.model).toEqual(unmeasurable('model inherited from session; manifest carries no agentName'))
  })
})

describe('buildGateRecord', () => {
  it('records the verdict and its violations', () => {
    expect(buildGateRecord({
      ...BASE,
      gate: 'coverage_spine',
      verdict: 'fail',
      violations: ['dimension Surface has no scenario'],
    })).toMatchObject({ gate: 'coverage_spine', verdict: 'fail', violations: ['dimension Surface has no scenario'] })
  })

  it('supports not_yet_evaluated so a live run never renders as broken', () => {
    const record = buildGateRecord({ ...BASE, gate: 'completeness', verdict: 'not_yet_evaluated' })
    expect(record.verdict).toBe('not_yet_evaluated')
    expect(record.violations).toEqual([])
  })
})

describe('buildInvocationRecord', () => {
  it('records the entry point and the resolved parameters it was called with', () => {
    expect(buildInvocationRecord({
      ...BASE,
      entry: 'runPhase.mjs phase4a',
      params: { feature_id: 'BCIN-8194', round: 2, drafting_mode: 'exhaustive' },
      promptPaths: ['drafts/phase4a_output_r2.md.prompt.txt'],
      manifestPath: '.orch-phase4a-manifest.json',
    })).toMatchObject({
      entry: 'runPhase.mjs phase4a',
      params: { feature_id: 'BCIN-8194', round: 2, drafting_mode: 'exhaustive' },
      prompt_paths: ['drafts/phase4a_output_r2.md.prompt.txt'],
      manifest_path: '.orch-phase4a-manifest.json',
    })
  })

  // The trace is append-only: a record that aliases a live options object gets
  // whatever the caller does to that object AFTER the write, and there is no
  // second write to correct it with.
  it('copies params rather than aliasing the caller’s object', () => {
    const params = { feature_id: 'BCIN-8194' }
    const record = buildInvocationRecord({ ...BASE, entry: 'runPhase.mjs phase1', params })
    params.feature_id = 'MUTATED'
    expect(record.params).toEqual({ feature_id: 'BCIN-8194' })
  })

  it('defaults prompt_paths to an empty list and manifest_path to null, never undefined', () => {
    const record = buildInvocationRecord({ ...BASE, entry: 'runPhase.mjs phase0', params: {} })
    expect(record.prompt_paths).toEqual([])
    expect(record.manifest_path).toBeNull()
    expect(validateRecord(record)).toEqual([])
  })

  // A stage that took no allowlisted parameters is a different claim from a
  // stage nobody instrumented, and `{}` is how the first one says so.
  it('keeps an empty params object legal — "called with none" is an answer', () => {
    expect(validateRecord(buildInvocationRecord({ ...BASE, entry: 'run.sh phase0_5', params: {} }))).toEqual([])
  })
})

describe('purity', () => {
  it('never mutates its input', () => {
    const input = { ...BASE, lifecycle: 'open', flags: ['--refine'] }
    const snapshot = JSON.parse(JSON.stringify(input))
    buildStageRecord(input)
    expect(input).toEqual(snapshot)
  })

  it('is deterministic — same input, byte-identical output', () => {
    const input = { ...BASE, name: 'load_spine', status: 'ok' }
    expect(JSON.stringify(buildStepRecord(input))).toBe(JSON.stringify(buildStepRecord(input)))
  })
})

// The invocation reducer — what each stage attempt was CALLED WITH.
//
// The interesting cases are all about honesty rather than folding. A run that
// predates invocation capture has no records at all, and the difference between
// "this stage took no parameters" and "nobody was recording parameters when
// this stage ran" is the whole reason the section exists. The reducer refuses to
// collapse them.
import { describe, it, expect } from 'vitest'
import { foldInvocations, invocationFor } from '../invocations.mjs'

const record = (overrides = {}) => ({
  schema_version: 1,
  kind: 'invocation',
  ts: '2026-07-28T03:41:06.700Z',
  run_id: '20260728T034041Z-020d2b9d',
  stage: 'phase1',
  attempt: 1,
  entry: 'runPhase.mjs phase1',
  params: { feature_id: 'BCIN-8194' },
  prompt_paths: [],
  manifest_path: null,
  ...overrides,
})

describe('foldInvocations', () => {
  it('returns one row per stage attempt, keyed the way cost_events joins', () => {
    const folded = foldInvocations([record(), record({ stage: 'phase4a', attempt: 2 })])
    expect(folded.map((row) => row.key)).toEqual(['phase1::1', 'phase4a::2'])
  })

  it('ignores every other record kind rather than guessing at their shape', () => {
    const folded = foldInvocations([
      { kind: 'stage', stage: 'phase1', attempt: 1, lifecycle: 'open' },
      { kind: 'io', stage: 'phase1', attempt: 1, direction: 'in', path: 'task.json' },
      record(),
    ])
    expect(folded).toHaveLength(1)
    expect(folded[0].entry).toBe('runPhase.mjs phase1')
  })

  // A resumed process re-opens the stage and writes a second invocation row for
  // the same attempt. The LAST one is what the attempt finally ran with — the
  // same rule stageRollup applies to a stage's outcome, and for the same reason.
  it('keeps the last record when one attempt was opened twice by a resume', () => {
    const folded = foldInvocations([
      record({ params: { feature_id: 'BCIN-8194', resumed: false } }),
      record({ ts: '2026-07-28T10:27:10.267Z', params: { feature_id: 'BCIN-8194', resumed: true } }),
    ])
    expect(folded).toHaveLength(1)
    expect(folded[0].params).toEqual({ feature_id: 'BCIN-8194', resumed: true })
    expect(folded[0].ts).toBe('2026-07-28T10:27:10.267Z')
  })

  it('carries the prompt and manifest paths a stage was handed', () => {
    const [row] = foldInvocations([record({
      prompt_paths: ['phase1_github_output.md.prompt.txt'],
      manifest_path: '.orch-phase1-manifest.json',
    })])
    expect(row.prompt_paths).toEqual(['phase1_github_output.md.prompt.txt'])
    expect(row.manifest_path).toBe('.orch-phase1-manifest.json')
  })

  // Half-written records are the NORMAL input here: the reducer runs against a
  // live run directory while a phase is still writing to it.
  it('survives a half-written record without inventing a shape for it', () => {
    const folded = foldInvocations([{ kind: 'invocation', stage: 'phase2', attempt: 1 }])
    expect(folded).toHaveLength(1)
    expect(folded[0].params).toEqual({})
    expect(folded[0].entry).toBeNull()
    expect(folded[0].prompt_paths).toEqual([])
  })

  it('never throws on garbage', () => {
    for (const garbage of [null, undefined, 'text', 42, {}]) {
      expect(() => foldInvocations(garbage)).not.toThrow()
      expect(foldInvocations(garbage)).toEqual([])
    }
  })

  it('does not mutate its input', () => {
    const input = [record()]
    const snapshot = JSON.parse(JSON.stringify(input))
    foldInvocations(input)
    expect(input).toEqual(snapshot)
  })
})

describe('invocationFor', () => {
  const folded = foldInvocations([record(), record({ stage: 'phase4a', attempt: 2 })])

  it('finds the row for a stage attempt', () => {
    expect(invocationFor(folded, 'phase4a', 2)?.entry).toBe('runPhase.mjs phase1')
  })

  // THE POINT OF THE WHOLE MODULE. A stage with no invocation row is not a
  // stage that took no parameters — it is a stage nobody recorded. Answering
  // `{}` here would render an empty parameter table that reads as a measured
  // fact, which is the silent absence this subsystem exists to remove.
  it('answers null for an unrecorded stage, never an empty parameter set', () => {
    expect(invocationFor(folded, 'phase7', 1)).toBeNull()
    expect(invocationFor([], 'phase1', 1)).toBeNull()
  })

  it('never throws on garbage', () => {
    expect(() => invocationFor(null, 'phase1', 1)).not.toThrow()
    expect(invocationFor(null, 'phase1', 1)).toBeNull()
  })
})

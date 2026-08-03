// PURE: the resolved parameters a phase was invoked with.
//
// The two properties that matter here are both about what is NOT in the output.
// The allowlist is a redaction boundary — the trace is append-only, so a secret
// written into it once is written forever — and an absent value must stay
// absent rather than becoming a `null` that reads as a measured "no value".
import { describe, it, expect } from 'vitest'
import { phaseInvocationParams, TRACED_ENV_FLAGS } from '../../lib/cli/phaseInvocationParams.mjs'

const RUN_DIR = '/tmp/fqpo-invocation-run'
const FEATURE = 'BCIN-1234'
const call = (overrides = {}) => phaseInvocationParams({
  phaseId: 'phase4a', featureId: FEATURE, runDir: RUN_DIR, task: {}, env: {}, ...overrides,
})

describe('phaseInvocationParams — the entry point', () => {
  it('names what was invoked, not merely the phase', () => {
    expect(call({ phaseId: 'phase4a' }).entry).toBe('runPhase.mjs phase4a')
  })
})

describe('phaseInvocationParams — the parameters', () => {
  it('always carries the coordinates every phase is called with', () => {
    expect(call().params).toMatchObject({ feature_id: FEATURE, run_dir: RUN_DIR, phase_id: 'phase4a' })
  })

  it.each([
    ['phase0_5', 'phase_0_runtime_setup'],
    ['phase1', 'phase_0_5_ux_preflight'],
  ])('separates executing %s from prior persisted state %s', (phaseId, prior) => {
    const params = call({ phaseId, task: { current_phase: prior } }).params
    expect(params).toMatchObject({ executing_phase: phaseId, state_phase_before_entry: prior })
    expect(params).not.toHaveProperty('current_phase')
  })

  it('carries the routing and mode decisions that change what a phase does', () => {
    const task = {
      selected_mode: 'full',
      drafting_mode: 'exhaustive',
      feature_type: 'parity_port',
      legacy_reference: 'BCIN-1000',
    }
    expect(call({ task }).params).toMatchObject({
      selected_mode: 'full',
      drafting_mode: 'exhaustive',
      feature_type: 'parity_port',
      legacy_reference: 'BCIN-1000',
    })
  })

  // A round-tracked phase reads the round through getNextPhaseRound, and "which
  // round was this" is the first question asked of any repeated phase.
  it('carries the round for a round-tracked phase', () => {
    expect(call({ phaseId: 'phase5a', task: { phase5a_round: 1 } }).params.round).toBe(2)
  })

  it('uses the recovered lifecycle round when task counters are stale', () => {
    expect(call({ phaseId: 'phase5a', task: { phase5a_round: 0 }, round: 2 }).params.round).toBe(2)
  })

  it('omits the round for a phase that has no rounds, rather than reporting a null one', () => {
    expect(call({ phaseId: 'phase2' }).params).not.toHaveProperty('round')
  })

  it('carries phase1’s source-family fan-out, which decides how many agents it spawns', () => {
    const params = call({ phaseId: 'phase1', task: { requested_source_families: ['jira', 'confluence'] } }).params
    expect(params.requested_source_families).toEqual(['jira', 'confluence'])
  })

  // An absent value must not become a null. `{ feature_type: null }` renders as
  // a row saying the feature type was measured and found empty, which is a
  // different and stronger claim than the field not being there.
  it('omits an absent field entirely rather than recording it as null', () => {
    const params = call({ task: {} }).params
    expect(params).not.toHaveProperty('feature_type')
    expect(params).not.toHaveProperty('legacy_reference')
    expect(Object.values(params).every((value) => value !== null)).toBe(true)
  })
})

describe('phaseInvocationParams — the env allowlist is a redaction boundary', () => {
  it('carries the FQPO flags that change pipeline behaviour', () => {
    const env = { FQPO_EXHAUSTIVE_DRAFT: '1', FQPO_XF_AUDIT_ENABLED: 'true' }
    expect(call({ env }).params.env).toEqual({ FQPO_EXHAUSTIVE_DRAFT: '1', FQPO_XF_AUDIT_ENABLED: 'true' })
  })

  // The trace is append-only. A credential written into it once cannot be
  // unwritten, so the boundary is an allowlist and never a denylist: a denylist
  // leaks the first variable nobody thought to exclude.
  it('drops everything not on the allowlist, including a credential-bearing URL', () => {
    const env = {
      FQPO_CDP_URL: 'http://localhost:9222/devtools/browser/SECRET-TOKEN',
      AWS_SECRET_ACCESS_KEY: 'nope',
      GITHUB_TOKEN: 'nope',
      FQPO_EXHAUSTIVE_DRAFT: '1',
    }
    const serialized = JSON.stringify(call({ env }).params)
    expect(serialized).not.toContain('SECRET-TOKEN')
    expect(serialized).not.toContain('nope')
    expect(call({ env }).params.env).toEqual({ FQPO_EXHAUSTIVE_DRAFT: '1' })
  })

  it('keeps FQPO_CDP_URL off the allowlist — its query string can carry a session token', () => {
    expect(TRACED_ENV_FLAGS).not.toContain('FQPO_CDP_URL')
  })

  it('keeps raw CLI text off the allowlist because it can contain tokens and operator paths', () => {
    const env = {
      FQPO_RUN_FLAGS: 'BCIN-8194 --figma-frames-dir /Users/operator/private/frames --confluence-url https://x?token=secret',
    }
    expect(TRACED_ENV_FLAGS).not.toContain('FQPO_RUN_FLAGS')
    expect(JSON.stringify(call({ env }).params)).not.toContain('/Users/operator/private')
    expect(JSON.stringify(call({ env }).params)).not.toContain('token=secret')
  })

  it('omits the env key entirely when no traced flag is set', () => {
    expect(call({ env: { PATH: '/usr/bin' } }).params).not.toHaveProperty('env')
  })
})

describe('phaseInvocationParams — purity', () => {
  it('is deterministic: same input, byte-identical output', () => {
    const task = { phase4a_round: 1, drafting_mode: 'exhaustive' }
    expect(JSON.stringify(call({ task }))).toBe(JSON.stringify(call({ task })))
  })

  it('does not mutate the task or env it is given', () => {
    const task = { phase4a_round: 1 }
    const env = { FQPO_EXHAUSTIVE_DRAFT: '1' }
    const before = JSON.stringify({ task, env })
    call({ task, env })
    expect(JSON.stringify({ task, env })).toBe(before)
  })

  it('never throws on a missing task or env', () => {
    expect(() => phaseInvocationParams({ phaseId: 'phase0', featureId: FEATURE, runDir: RUN_DIR })).not.toThrow()
    expect(phaseInvocationParams({ phaseId: 'phase0', featureId: FEATURE, runDir: RUN_DIR }).params.phase_id)
      .toBe('phase0')
  })
})

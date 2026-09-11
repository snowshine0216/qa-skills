// Task 7 — scratch clone fingerprinting, master-check serialization vs value
// parallelism, and cleanup-after-terminal decisions (ADR 0024 decision 3/7, plan D6).
// Pure decisions only — the actual clone/save/delete I/O stays at the pipeline/executionStage.mjs edge.
import { describe, it, expect } from 'vitest'
import {
  computeScratchFingerprint,
  producedArtifact,
  planCheckExecutionOrder,
  planScratchCleanup,
} from '../../lib/coverage-contract/scratchLifecycle.mjs'

describe('computeScratchFingerprint', () => {
  const base = { unitId: 'scenario-04--Library-Report--authoring', fixtureName: 'QA-Fixture', envBuildIdentity: { env: 'e', build: 'b' }, contractVersion: 2 }

  it('is deterministic — same inputs always produce the same fingerprint', () => {
    expect(computeScratchFingerprint(base)).toBe(computeScratchFingerprint({ ...base }))
  })

  it('changes when the fixture changes', () => {
    expect(computeScratchFingerprint(base)).not.toBe(computeScratchFingerprint({ ...base, fixtureName: 'Other-Fixture' }))
  })

  it('changes when the env/build identity changes', () => {
    expect(computeScratchFingerprint(base)).not.toBe(computeScratchFingerprint({ ...base, envBuildIdentity: { env: 'e', build: 'b2' } }))
  })

  it('changes when the contract version changes', () => {
    expect(computeScratchFingerprint(base)).not.toBe(computeScratchFingerprint({ ...base, contractVersion: 1 }))
  })

  it('changes when the unit id changes', () => {
    expect(computeScratchFingerprint(base)).not.toBe(computeScratchFingerprint({ ...base, unitId: 'some-other-unit' }))
  })
})

describe('producedArtifact — did the producer save reach completion?', () => {
  it('pass means the artifact was saved', () => {
    expect(producedArtifact('pass')).toBe(true)
  })

  it('fail (a non-blocking later value assertion) STILL means the artifact was saved', () => {
    expect(producedArtifact('fail')).toBe(true)
  })

  it('blocked means the setup/save itself failed — no artifact', () => {
    expect(producedArtifact('blocked')).toBe(false)
  })

  it('pending/degraded/anything else is not a completed save', () => {
    expect(producedArtifact('pending')).toBe(false)
    expect(producedArtifact('degraded')).toBe(false)
    expect(producedArtifact(undefined)).toBe(false)
  })
})

describe('planCheckExecutionOrder — master checks serialize within a shared unit', () => {
  const checks = [
    { check_id: 'c-date' }, { check_id: 'c-string' }, { check_id: 'c-char' },
  ]

  it('defaults to sequential when the unit does not declare scratch isolation', () => {
    const plan = planCheckExecutionOrder({ id: 'u1' }, checks)
    expect(plan.mode).toBe('sequential')
    expect(plan.order).toEqual(['c-date', 'c-string', 'c-char'])
  })

  it('stays sequential even when scratch_isolated is falsy/absent explicitly', () => {
    const plan = planCheckExecutionOrder({ id: 'u1', scratch_isolated: false }, checks)
    expect(plan.mode).toBe('sequential')
  })

  it('allows parallel execution ONLY when the manifest proves isolated snapshots/scratch (scratch_isolated: true)', () => {
    const plan = planCheckExecutionOrder({ id: 'u1', scratch_isolated: true }, checks)
    expect(plan.mode).toBe('parallel')
    // Even in parallel mode every check keeps its own identity — order is preserved as a list.
    expect(plan.order).toEqual(['c-date', 'c-string', 'c-char'])
  })
})

describe('planScratchCleanup — cleanup only after the chain is terminal, evidence retained', () => {
  it('does not clean up while the producer itself is still in progress', () => {
    const plan = planScratchCleanup({ producerStatus: 'in_progress', dependentStatuses: [] })
    expect(plan.cleanup).toBe(false)
    expect(plan.reason).toBe('chain_in_progress')
  })

  it('does not clean up once the producer is terminal but a dependent consumer is still pending', () => {
    const plan = planScratchCleanup({ producerStatus: 'pass', dependentStatuses: ['pending'] })
    expect(plan.cleanup).toBe(false)
  })

  it('cleans up once the producer AND every dependent consumer are terminal', () => {
    const plan = planScratchCleanup({ producerStatus: 'pass', dependentStatuses: ['pass', 'fail'] })
    expect(plan.cleanup).toBe(true)
    expect(plan.reason).toBe('chain_terminal')
  })

  it('a producer with no dependents cleans up once its own status is terminal', () => {
    expect(planScratchCleanup({ producerStatus: 'blocked', dependentStatuses: [] }).cleanup).toBe(true)
  })

  it('fail and blocked both count as terminal (not only pass)', () => {
    expect(planScratchCleanup({ producerStatus: 'fail', dependentStatuses: [] }).cleanup).toBe(true)
    expect(planScratchCleanup({ producerStatus: 'blocked', dependentStatuses: [] }).cleanup).toBe(true)
  })

  it('refuses cleanup after a producer pass while a consumer is still running', () => {
    const plan = planScratchCleanup({ producerStatus: 'pass', dependentStatuses: ['running'] })
    expect(plan.cleanup).toBe(false)
    expect(plan.reason).toBe('chain_in_progress')
  })

  it('never cleans up after the producer alone when consumers exist', () => {
    expect(planScratchCleanup({ producerStatus: 'pass', dependentStatuses: ['in_progress'] }).cleanup).toBe(false)
  })

  it('cleans up once the producer and every consumer are terminal', () => {
    expect(planScratchCleanup({ producerStatus: 'pass', dependentStatuses: ['pass', 'blocked'] }).cleanup).toBe(true)
  })
})

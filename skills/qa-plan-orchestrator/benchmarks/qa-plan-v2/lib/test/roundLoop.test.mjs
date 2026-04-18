import { describe, it, expect, vi } from 'vitest'
import { runPhaseWithRetries } from '../roundLoop.mjs'

function makeRunPhaseOnce(outcomes) {
  let i = 0
  return vi.fn(async () => {
    const outcome = outcomes[Math.min(i, outcomes.length - 1)]
    i += 1
    return outcome
  })
}

describe('runPhaseWithRetries', () => {
  it('stops after round 1 when first attempt passes', async () => {
    const runPhaseOnce = makeRunPhaseOnce([{ ok: true, validators: [{ name: 'x', ok: true, failures: [] }], duration_ms: 100 }])
    const postFailureHook = vi.fn()

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 3, runPhaseOnce, postFailureHook,
    })

    expect(result.ok).toBe(true)
    expect(result.finalRound).toBe(1)
    expect(result.rescue).toBe(false)
    expect(result.exhausted).toBe(false)
    expect(result.rounds).toHaveLength(1)
    expect(runPhaseOnce).toHaveBeenCalledTimes(1)
    expect(postFailureHook).not.toHaveBeenCalled()
  })

  it('rescues on round 2 after round 1 fails', async () => {
    const fail = { ok: false, validators: [{ name: 'phase4a_draft', ok: false, failures: ['banned phrase'] }], duration_ms: 100 }
    const pass = { ok: true, validators: [{ name: 'phase4a_draft', ok: true, failures: [] }], duration_ms: 120 }
    const runPhaseOnce = makeRunPhaseOnce([fail, pass])
    const postFailureHook = vi.fn()

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 3, runPhaseOnce, postFailureHook,
    })

    expect(result.ok).toBe(true)
    expect(result.finalRound).toBe(2)
    expect(result.rescue).toBe(true)
    expect(result.rounds).toHaveLength(2)
    expect(runPhaseOnce).toHaveBeenCalledTimes(2)
    expect(postFailureHook).toHaveBeenCalledTimes(1)
    expect(postFailureHook).toHaveBeenCalledWith(expect.objectContaining({
      round: 1, phaseId: 'phase4a', validators: fail.validators,
    }))
  })

  it('exhausts when all rounds fail', async () => {
    const fail = { ok: false, validators: [{ name: 'phase4a_draft', ok: false, failures: ['f'] }], duration_ms: 100 }
    const runPhaseOnce = makeRunPhaseOnce([fail, fail, fail])
    const postFailureHook = vi.fn()

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 3, runPhaseOnce, postFailureHook,
    })

    expect(result.ok).toBe(false)
    expect(result.finalRound).toBe(3)
    expect(result.rescue).toBe(false)
    expect(result.exhausted).toBe(true)
    expect(result.rounds).toHaveLength(3)
    expect(runPhaseOnce).toHaveBeenCalledTimes(3)
    expect(postFailureHook).toHaveBeenCalledTimes(2) // between rounds 1-2 and 2-3; NOT after round 3
  })

  it('behaves as one-shot when maxRounds=1', async () => {
    const fail = { ok: false, validators: [{ name: 'phase4a_draft', ok: false, failures: ['f'] }], duration_ms: 100 }
    const runPhaseOnce = makeRunPhaseOnce([fail])
    const postFailureHook = vi.fn()

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 1, runPhaseOnce, postFailureHook,
    })

    expect(result.ok).toBe(false)
    expect(result.finalRound).toBe(1)
    expect(result.exhausted).toBe(true)
    expect(postFailureHook).not.toHaveBeenCalled()
    expect(runPhaseOnce).toHaveBeenCalledTimes(1)
  })

  it('stops early if runPhaseOnce throws', async () => {
    const runPhaseOnce = vi.fn().mockRejectedValueOnce(new Error('subprocess crashed'))
    const postFailureHook = vi.fn()
    await expect(runPhaseWithRetries({
      phaseId: 'phase4a', featureId: 'F1', runDir: '/tmp/x', fixtureDir: '/tmp/fx',
      maxRounds: 3, runPhaseOnce, postFailureHook,
    })).rejects.toThrow(/subprocess crashed/)
    expect(postFailureHook).not.toHaveBeenCalled()
  })
})

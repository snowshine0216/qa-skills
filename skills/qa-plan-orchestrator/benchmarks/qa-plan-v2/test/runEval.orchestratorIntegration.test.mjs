import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { isOrchestratorMode, getPhaseMaxRoundsForEval } from '../run-eval.mjs'
import { __resetMaxRoundsCache } from '../lib/retryConfig.mjs'
import { __resetPhaseRetryCache } from '../lib/phaseRetryConfig.mjs'

describe('run-eval - orchestrator integration', () => {
  beforeEach(() => {
    __resetMaxRoundsCache()
    __resetPhaseRetryCache()
  })

  afterEach(() => {
    delete process.env.SPAWN_BRIDGE
    delete process.env.MAX_PHASE_ROUNDS
    __resetMaxRoundsCache()
    __resetPhaseRetryCache()
  })

  it('should detect orchestrator mode from SPAWN_BRIDGE env var', () => {
    process.env.SPAWN_BRIDGE = 'orchestrator'
    expect(isOrchestratorMode()).toBe(true)

    process.env.SPAWN_BRIDGE = 'copilot'
    expect(isOrchestratorMode()).toBe(false)

    delete process.env.SPAWN_BRIDGE
    expect(isOrchestratorMode()).toBe(false)
  })

  it('should use phase-specific max rounds', () => {
    delete process.env.MAX_PHASE_ROUNDS
    __resetPhaseRetryCache()

    expect(getPhaseMaxRoundsForEval('phase4a')).toBe(5)
    expect(getPhaseMaxRoundsForEval('phase4b')).toBe(3)
    expect(getPhaseMaxRoundsForEval('phase3')).toBe(1)
  })

  it('should respect global override for all phases', () => {
    process.env.MAX_PHASE_ROUNDS = '2'
    __resetPhaseRetryCache()

    expect(getPhaseMaxRoundsForEval('phase4a')).toBe(2)
    expect(getPhaseMaxRoundsForEval('phase4b')).toBe(2)
  })
})

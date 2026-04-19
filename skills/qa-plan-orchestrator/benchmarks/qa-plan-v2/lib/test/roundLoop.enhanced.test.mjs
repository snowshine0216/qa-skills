import { describe, it, expect, vi } from 'vitest'
import { runPhaseWithRetries } from '../roundLoop.mjs'

describe('roundLoop - sequential round numbering', () => {
  it('should call runPhaseOnce with sequential round numbers and return correct result', async () => {
    const mockRunPhaseOnce = vi.fn()
      .mockResolvedValueOnce({ ok: false, duration_ms: 100, validators: ['error1'] })
      .mockResolvedValueOnce({ ok: false, duration_ms: 150, validators: ['error2'] })
      .mockResolvedValueOnce({ ok: true, duration_ms: 200, validators: [] })

    const mockPostFailureHook = vi.fn().mockResolvedValue(undefined)

    const result = await runPhaseWithRetries({
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      runDir: '/tmp/test',
      fixtureDir: '/fixtures',
      maxRounds: 3,
      runPhaseOnce: mockRunPhaseOnce,
      postFailureHook: mockPostFailureHook,
    })

    expect(mockRunPhaseOnce).toHaveBeenNthCalledWith(1, {
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      runDir: '/tmp/test',
      fixtureDir: '/fixtures',
      round: 1
    })
    expect(mockRunPhaseOnce).toHaveBeenNthCalledWith(2, {
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      runDir: '/tmp/test',
      fixtureDir: '/fixtures',
      round: 2
    })
    expect(mockRunPhaseOnce).toHaveBeenNthCalledWith(3, {
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      runDir: '/tmp/test',
      fixtureDir: '/fixtures',
      round: 3
    })

    expect(result.ok).toBe(true)
    expect(result.finalRound).toBe(3)
    expect(result.rescue).toBe(true)
  })
})

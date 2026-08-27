import { describe, expect, it } from 'vitest'
import { resolveStall } from '../../lib/dispatch-control/stallResolution.mjs'

const unit = { id: 'scenario-17', steps_total: 4 }

describe('resolveStall', () => {
  it('waits while an invalid output is still changing', () => {
    expect(resolveStall({ observation: { kind: 'changing' }, attempt: 1, maxAttempts: 3, unit })).toEqual({ kind: 'wait' })
  })

  it('waits before the 45-minute observation becomes stalled', () => {
    expect(resolveStall({ observation: { kind: 'invalid' }, attempt: 1, maxAttempts: 3, unit })).toEqual({ kind: 'wait' })
  })

  for (const attempt of [1, 2]) {
    it(`retries stalled attempt ${attempt} at the next generation`, () => {
      expect(resolveStall({ observation: { kind: 'stalled' }, attempt, maxAttempts: 3, unit })).toEqual({
        kind: 'retry', nextGeneration: attempt + 1,
      })
    })
  }

  it('exhausts attempt 3 as blocked with the exact Silent-child result', () => {
    expect(resolveStall({ observation: { kind: 'stalled' }, attempt: 3, maxAttempts: 3, unit })).toEqual({
      kind: 'exhausted',
      syntheticResult: {
        scenario_id: 'scenario-17',
        status: 'blocked',
        status_reason: {
          code: 'RETRY_EXHAUSTED',
          detail: 'No valid output_path update for 45 minutes across 3 attempts',
        },
        steps_total: 4,
        steps_pass: 0,
        observations: ['Executor exhausted after a Silent-child stall.'],
        errors: [],
      },
    })
  })
})

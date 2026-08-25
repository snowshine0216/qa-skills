import { describe, it, expect } from 'vitest'
import { UsageError } from '../../lib/cli/parseArgs.mjs'
import { assertApprovePlanAllowed } from '../../lib/cli/approvePlanGuard.mjs'

describe('assertApprovePlanAllowed', () => {
  it('is a no-op when the flag is absent', () => {
    expect(() => assertApprovePlanAllowed({ approvePlan: false }, { stages: {} })).not.toThrow()
  })

  it('is usage exit 1 when --approve-plan arrives before the plan halt', () => {
    try {
      assertApprovePlanAllowed({ approvePlan: true }, { stages: { plan: { status: 'pending' } } })
      throw new Error('expected UsageError')
    } catch (error) {
      expect(error).toBeInstanceOf(UsageError)
      expect(error.code).toBe(1)
      expect(error.message).toMatch(/--approve-plan/)
    }
  })

  it('allows the flag when plan has halted', () => {
    expect(() => assertApprovePlanAllowed(
      { approvePlan: true },
      { stages: { plan: { status: 'halted' } } },
    )).not.toThrow()
  })

  it('allows the flag when plan_digest is already set after a prior halt', () => {
    expect(() => assertApprovePlanAllowed(
      { approvePlan: true },
      {
        stages: { plan: { status: 'completed' } },
        plan_digest: 'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      },
    )).not.toThrow()
  })
})

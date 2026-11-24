import { describe, it, expect } from 'vitest'
import { UsageError } from '../../lib/cli/parseArgs.mjs'
import { assertPlanFeedbackAllowed } from '../../lib/cli/planFeedbackGuard.mjs'

const DIGEST = 'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'

const throwsUsage = (parsed, task) => {
  try {
    assertPlanFeedbackAllowed(parsed, task)
    throw new Error('expected UsageError')
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError)
    expect(error.code).toBe(1)
    return error
  }
}

describe('assertPlanFeedbackAllowed', () => {
  it('is a no-op when the flag is absent', () => {
    expect(() => assertPlanFeedbackAllowed(
      { approvePlan: false },
      { stages: {} },
    )).not.toThrow()
  })

  it('rejects --approve-plan together with --plan-feedback', () => {
    const error = throwsUsage(
      { approvePlan: true, planFeedback: '/tmp/feedback.md' },
      { stages: { plan: { status: 'halted' } }, plan_digest: DIGEST },
    )
    expect(error.message).toMatch(/mutually exclusive/)
    expect(error.message).toMatch(/--approve-plan/)
    expect(error.message).toMatch(/--plan-feedback/)
  })

  it('is usage when --plan-feedback arrives before the plan halt', () => {
    const error = throwsUsage(
      { planFeedback: '/tmp/feedback.md' },
      { stages: { plan: { status: 'pending' } }, plan_digest: null },
    )
    expect(error.message).toMatch(/--plan-feedback/)
    expect(error.message).toMatch(/plan-unconfirmed halt/)
  })

  it('is usage when --plan-feedback is passed on a mint with no prior halt', () => {
    const error = throwsUsage(
      { planFeedback: '/tmp/feedback.md', resume: false },
      { stages: { plan: { status: 'pending' } } },
    )
    expect(error.message).toMatch(/--plan-feedback/)
    expect(error.message).toMatch(/plan-unconfirmed halt/)
  })

  it('allows the flag when plan has halted', () => {
    expect(() => assertPlanFeedbackAllowed(
      { planFeedback: '/tmp/feedback.md' },
      { stages: { plan: { status: 'halted' } } },
    )).not.toThrow()
  })

  it('refuses the flag once author has started, pointing to --supersede-run (#1199)', () => {
    for (const status of ['in_progress', 'halted', 'completed', 'failed']) {
      const error = throwsUsage(
        { planFeedback: '/tmp/feedback.md' },
        {
          stages: { plan: { status: 'completed' }, bind: { status: 'completed' }, author: { status } },
          plan_digest: DIGEST,
        },
      )
      expect(error.message).toMatch(/author/)
      expect(error.message).toMatch(/--supersede-run/)
    }
  })

  it('refuses the flag when a stage after author has run', () => {
    const error = throwsUsage(
      { planFeedback: '/tmp/feedback.md' },
      {
        stages: { plan: { status: 'completed' }, author: { status: 'pending' }, ci_run: { status: 'failed' } },
        plan_digest: DIGEST,
      },
    )
    expect(error.message).toMatch(/ci_run/)
  })

  it('still allows the flag after bind completed but before author started', () => {
    expect(() => assertPlanFeedbackAllowed(
      { planFeedback: '/tmp/feedback.md' },
      {
        stages: { plan: { status: 'completed' }, bind: { status: 'completed' }, author: { status: 'pending' } },
        plan_digest: DIGEST,
      },
    )).not.toThrow()
  })

  it('allows the flag when plan_digest is already set after a prior halt', () => {
    expect(() => assertPlanFeedbackAllowed(
      { planFeedback: '/tmp/feedback.md' },
      {
        stages: { plan: { status: 'completed' } },
        plan_digest: DIGEST,
      },
    )).not.toThrow()
  })
})

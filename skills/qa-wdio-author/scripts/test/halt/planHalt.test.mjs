import { describe, it, expect } from 'vitest'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { formatPlanHalt } from '../../lib/halt/planHalt.mjs'

const ABC_DIGEST = 'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'

describe('formatPlanHalt', () => {
  const halt = formatPlanHalt({
    feature: 'BCIN-9122',
    runId: '20260826T000000Z-abcd1234',
  })

  it('omitting digest does not invent PLAN_DIGEST (Stage 2 stub)', () => {
    expect(halt).toContain('HALT_REASON: plan-unconfirmed')
    expect(halt).toContain('PHASE: plan')
    expect(halt).toContain('NEXT_ACTION:')
    expect(halt).toContain('--approve-plan')
    expect(halt).toContain('--plan-feedback FEEDBACK_FILE')
    expect(halt).toContain('--resume')
    expect(halt).toContain('--run-id 20260826T000000Z-abcd1234')
    expect(halt).not.toContain('PLAN_DIGEST:')
    expect(halt).not.toMatch(/password/i)
    expect(isOperatorAskHalt(halt)).toBe(true)
  })

  it('inserts PLAN_DIGEST before NEXT_ACTION when digest is provided', () => {
    const withDigest = formatPlanHalt({
      feature: 'BCIN-9122',
      runId: '20260826T000000Z-abcd1234',
      digest: ABC_DIGEST,
    })
    expect(withDigest).toContain(`PLAN_DIGEST: ${ABC_DIGEST}`)
    expect(withDigest).not.toContain('sha256:sha256:')
    expect(withDigest).toContain('EXPECTED_INPUT: ledger/automation_contract.json')
    expect(withDigest).not.toContain('EXPECTED_INPUT: automation_plan.md')
    expect(withDigest).toContain('EXPECTED_OUTPUT: --approve-plan whose digest matches PLAN_DIGEST')
    expect(withDigest).toContain('--plan-feedback FEEDBACK_FILE')
    expect(withDigest.indexOf('PLAN_DIGEST:')).toBeLessThan(withDigest.indexOf('NEXT_ACTION:'))
    expect(withDigest).not.toMatch(/password/i)
    expect(isOperatorAskHalt(withDigest)).toBe(true)
  })
})

import { describe, it, expect } from 'vitest'
import { ENV_URLS } from '../../lib/cli/envMap.mjs'
import { contractDigest } from '../../lib/contract/paths.mjs'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { formatPlanHalt, planHaltMarkdown } from '../../lib/halt/planHalt.mjs'
import { planDigest } from '../../lib/plan/planDigest.mjs'
import { renderAutomationPlan } from '../../lib/plan/renderAutomationPlan.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const CONTRACT = loadContractFixture('tc-shape')

const PLAN_INPUT = Object.freeze({
  contract: CONTRACT,
  parsed: { feature: 'BCIN-9122' },
  task: {
    env: 'pq2sm',
    env_url: ENV_URLS.pq2sm,
    automation_user: 'tqmsuser',
  },
})

const RUN = Object.freeze({
  feature: 'BCIN-9122',
  runId: '20260826T000000Z-abcd1234',
})

describe('formatPlanHalt digest form', () => {
  const planMarkdown = renderAutomationPlan(PLAN_INPUT)
  const digest = contractDigest(CONTRACT)
  const halt = formatPlanHalt({ ...RUN, digest })

  it('emits plan-unconfirmed with PLAN_DIGEST of the contract, not markdown bytes', () => {
    expect(halt).toContain('HALT_REASON: plan-unconfirmed')
    expect(halt).toContain('PHASE: plan')
    expect(halt).toContain('EXPECTED_INPUT: ledger/automation_contract.json')
    expect(halt).not.toContain('EXPECTED_INPUT: automation_plan.md')
    expect(halt).toContain('EXPECTED_OUTPUT: --approve-plan whose digest matches PLAN_DIGEST')
    expect(halt).toContain(`PLAN_DIGEST: ${digest}`)
    expect(halt).toMatch(/^PLAN_DIGEST: sha256:[a-f0-9]{64}$/m)
    expect(digest).not.toBe(planDigest(planMarkdown))
    expect(halt).toContain('--approve-plan')
    expect(halt).toContain('--plan-feedback FEEDBACK_FILE')
    expect(halt).toContain('--resume')
    expect(halt).toContain('--run-id 20260826T000000Z-abcd1234')
    expect(halt).not.toMatch(/password/i)
    expect(isOperatorAskHalt(halt)).toBe(true)
  })
})

describe('planHaltMarkdown', () => {
  const planMarkdown = renderAutomationPlan(PLAN_INPUT)
  const digest = contractDigest(CONTRACT)
  const structuredHalt = formatPlanHalt({ ...RUN, digest })
  const markdown = planHaltMarkdown({ structuredHalt, planMarkdown })

  it('is one file: halt block plus inlined automation_plan.md', () => {
    expect(markdown).toContain('# Halt — plan')
    expect(markdown).toContain(structuredHalt)
    expect(markdown).toContain('# Automation plan — BCIN-9122')
    expect(markdown).toContain(planMarkdown.trimEnd())
    expect(markdown).toMatch(/```\nHALT_REASON:/)
    expect(markdown).toContain('---')
    expect(markdown.indexOf('```')).toBeLessThan(markdown.indexOf('---'))
    expect(markdown.indexOf('---')).toBeLessThan(markdown.indexOf('# Automation plan'))
    expect(markdown).toContain('HALT_REASON:')
    expect(markdown).toContain('NEXT_ACTION:')
    expect(isOperatorAskHalt(markdown)).toBe(true)
  })

  it('keeps PLAN_DIGEST as the contract digest, not a hash of the halt wrapper', () => {
    expect(markdown).toContain(`PLAN_DIGEST: ${digest}`)
    expect(planDigest(markdown)).not.toBe(digest)
    expect(planDigest(planMarkdown)).not.toBe(digest)
  })
})

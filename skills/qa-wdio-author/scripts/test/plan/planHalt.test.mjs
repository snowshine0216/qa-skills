import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { formatPlanHalt, planHaltMarkdown } from '../../lib/halt/planHalt.mjs'
import { planDigest } from '../../lib/plan/planDigest.mjs'
import { renderAutomationPlan } from '../../lib/plan/renderAutomationPlan.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const BIND_FIXTURE = JSON.parse(
  readFileSync(join(here, '..', 'bind', 'fixtures', 'valid-bind-map.json'), 'utf8'),
)

const PLAN_INPUT = Object.freeze({
  feature: 'BCED-5250',
  env: 'u6btx',
  envUrl: 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/',
  automationUser: 'eligible',
  ineligibleUser: 'hidden',
  requireIneligibleUser: true,
  bindMap: BIND_FIXTURE,
})

const RUN = Object.freeze({
  feature: 'BCED-5250',
  runId: '20260824T000000Z-abcd1234',
})

describe('formatPlanHalt digest form', () => {
  const planMarkdown = renderAutomationPlan(PLAN_INPUT)
  const digest = planDigest(planMarkdown)
  const halt = formatPlanHalt({ ...RUN, digest })

  it('emits plan-unconfirmed with PLAN_DIGEST of the plan bytes', () => {
    expect(halt).toContain('HALT_REASON: plan-unconfirmed')
    expect(halt).toContain('PHASE: plan')
    expect(halt).toContain('EXPECTED_INPUT: automation_plan.md')
    expect(halt).toContain('EXPECTED_OUTPUT: --approve-plan whose digest matches PLAN_DIGEST')
    expect(halt).toContain(`PLAN_DIGEST: ${digest}`)
    expect(halt).toMatch(/^PLAN_DIGEST: sha256:[a-f0-9]{64}$/m)
    expect(halt).toContain('--approve-plan')
    expect(halt).toContain('--resume')
    expect(halt).toContain('--run-id 20260824T000000Z-abcd1234')
    expect(halt).not.toMatch(/password/i)
    expect(isOperatorAskHalt(halt)).toBe(true)
  })
})

describe('planHaltMarkdown', () => {
  const planMarkdown = renderAutomationPlan(PLAN_INPUT)
  const digest = planDigest(planMarkdown)
  const structuredHalt = formatPlanHalt({ ...RUN, digest })
  const markdown = planHaltMarkdown({ structuredHalt, planMarkdown })

  it('is one file: halt block plus inlined automation_plan.md', () => {
    expect(markdown).toContain('# Halt — plan')
    expect(markdown).toContain(structuredHalt)
    expect(markdown).toContain('# Automation plan — BCED-5250 Tracer')
    expect(markdown).toContain(planMarkdown.trimEnd())
    expect(markdown).toMatch(/```\nHALT_REASON:/)
    expect(markdown).toContain('---')
    expect(markdown.indexOf('```')).toBeLessThan(markdown.indexOf('---'))
    expect(markdown.indexOf('---')).toBeLessThan(markdown.indexOf('# Automation plan'))
    expect(markdown).toContain('HALT_REASON:')
    expect(markdown).toContain('NEXT_ACTION:')
    expect(isOperatorAskHalt(markdown)).toBe(true)
  })

  it('digests the plan bytes, not the halt wrapper', () => {
    expect(markdown).toContain(`PLAN_DIGEST: ${digest}`)
    expect(planDigest(markdown)).not.toBe(digest)
  })
})

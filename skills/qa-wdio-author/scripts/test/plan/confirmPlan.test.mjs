import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENV_URLS } from '../../lib/cli/envMap.mjs'
import { confirmPlan } from '../../lib/plan/confirmPlan.mjs'
import { planDigest } from '../../lib/plan/planDigest.mjs'
import { renderAutomationPlan } from '../../lib/plan/renderAutomationPlan.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAN_FIXTURE = join(HERE, '..', 'inputs', 'fixtures', 'qa_plan_with_scenario-26.md')
const BIND_FIXTURE = join(HERE, '..', 'bind', 'fixtures', 'valid-bind-map.json')
const BIND_VALUE = JSON.parse(readFileSync(BIND_FIXTURE, 'utf8'))

function taskFor(runDir, overrides = {}) {
  const qaPlan = join(runDir, 'qa_plan_final.md')
  copyFileSync(PLAN_FIXTURE, qaPlan)
  writeFileSync(join(runDir, 'bind_map.json'), readFileSync(BIND_FIXTURE))
  return {
    env: 'u6btx',
    env_url: ENV_URLS.u6btx,
    qa_plan: qaPlan,
    automation_user: 'eligible',
    ineligible_user: 'hidden',
    plan_digest: null,
    plan_approval: null,
    ...overrides,
  }
}

describe('confirmPlan', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-confirm-plan-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes automation_plan.md once and halts with that digest', async () => {
    const task = taskFor(runDir)
    const result = await confirmPlan({
      runDir,
      parsed: { feature: 'BCED-5250', approvePlan: false },
      task,
    })
    const written = readFileSync(join(runDir, 'automation_plan.md'), 'utf8')
    const expected = renderAutomationPlan({
      feature: 'BCED-5250',
      env: 'u6btx',
      envUrl: ENV_URLS.u6btx,
      automationUser: 'eligible',
      ineligibleUser: 'hidden',
      requireIneligibleUser: true,
      bindMap: BIND_VALUE,
    })
    expect(written).toBe(expected)
    expect(result.status).toBe('halt')
    expect(result.digest).toBe(planDigest(expected))
    expect(result.task.plan_digest).toBe(result.digest)
    expect(result.task.plan_approval).toBeNull()
    expect(task.plan_digest).toBeNull()
  })

  it('does not overwrite an existing automation_plan.md', async () => {
    const task = taskFor(runDir)
    const existing = '# flipped plan\n'
    writeFileSync(join(runDir, 'automation_plan.md'), existing)
    const result = await confirmPlan({
      runDir,
      parsed: { feature: 'BCED-5250', approvePlan: false },
      task,
    })
    expect(readFileSync(join(runDir, 'automation_plan.md'), 'utf8')).toBe(existing)
    expect(result.digest).toBe(planDigest(existing))
    expect(result.status).toBe('halt')
  })

  it('approves when --approve-plan matches the last offered digest', async () => {
    const existing = '# frozen plan\n'
    const digest = planDigest(existing)
    const task = taskFor(runDir, { plan_digest: digest })
    writeFileSync(join(runDir, 'automation_plan.md'), existing)
    const result = await confirmPlan({
      runDir,
      parsed: { feature: 'BCED-5250', approvePlan: true },
      task,
    })
    expect(result.status).toBe('approved')
    expect(result.task.plan_approval).toEqual({
      approved: true,
      digest,
      approved_at: result.task.plan_approval.approved_at,
    })
    expect(result.task.plan_digest).toBe(digest)
    expect(readFileSync(join(runDir, 'automation_plan.md'), 'utf8')).toBe(existing)
  })

  it('returns frozen when an approval still matches the file bytes', async () => {
    const existing = '# frozen plan\n'
    const digest = planDigest(existing)
    const task = taskFor(runDir, {
      plan_digest: digest,
      plan_approval: { approved: true, digest, approved_at: '2026-08-24T00:00:00.000Z' },
    })
    writeFileSync(join(runDir, 'automation_plan.md'), existing)
    const result = await confirmPlan({
      runDir,
      parsed: { feature: 'BCED-5250', approvePlan: false },
      task,
    })
    expect(result.status).toBe('frozen')
    expect(result.task.plan_approval.approved).toBe(true)
    expect(result.task.plan_approval.digest).toBe(digest)
  })

  it('clears a previous approval when bytes no longer match', async () => {
    const original = '# original plan\n'
    const originalDigest = planDigest(original)
    const flipped = '$ original plan\n'
    const task = taskFor(runDir, {
      plan_digest: originalDigest,
      plan_approval: {
        approved: true,
        digest: originalDigest,
        approved_at: '2026-08-24T00:00:00.000Z',
      },
    })
    writeFileSync(join(runDir, 'automation_plan.md'), flipped)
    const result = await confirmPlan({
      runDir,
      parsed: { feature: 'BCED-5250', approvePlan: true },
      task,
    })
    expect(result.status).toBe('halt')
    expect(result.digest).toBe(planDigest(flipped))
    expect(result.task.plan_digest).toBe(result.digest)
    expect(result.task.plan_approval).toBeNull()
  })

  it('falls back to Boolean(ineligible_user) when the QA plan cannot be read', async () => {
    writeFileSync(join(runDir, 'bind_map.json'), readFileSync(BIND_FIXTURE))
    const result = await confirmPlan({
      runDir,
      parsed: { feature: 'BCED-5250' },
      task: {
        env: 'u6btx',
        env_url: ENV_URLS.u6btx,
        qa_plan: join(runDir, 'missing.md'),
        automation_user: 'eligible',
        ineligible_user: 'hidden',
      },
    })
    expect(result.status).toBe('halt')
    expect(result.planMarkdown).toContain('Automation ineligible user')
  })
})

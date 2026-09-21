import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { execFileSync } from 'node:child_process'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ENV_URLS } from '../../lib/cli/envMap.mjs'
import {
  automationPlanPath,
  contractDigest,
  contractPath,
} from '../../lib/contract/paths.mjs'
import { writeExtract } from '../analyze/writeExtract.mjs'
import { confirmPlan } from '../../lib/plan/confirmPlan.mjs'
import { planDigest } from '../../lib/plan/planDigest.mjs'
import { renderAutomationPlan } from '../../lib/plan/renderAutomationPlan.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import {
  reuseEvidenceDigest,
  reuseEvidencePath,
} from '../../../../../lib/wdio/reuse/readReuseEvidence.mjs'

function reverseKeys(value) {
  if (Array.isArray(value)) return value.map(reverseKeys)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).reverse().map((key) => [key, reverseKeys(value[key])]),
    )
  }
  return value
}

function seedContract(runDir, contract) {
  mkdirSync(join(runDir, 'ledger'), { recursive: true })
  writeFileSync(contractPath(runDir), JSON.stringify(contract))
}

function seedMarkdown(runDir, markdown) {
  mkdirSync(join(runDir, 'work'), { recursive: true })
  writeFileSync(automationPlanPath(runDir), markdown)
}

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS,
  }).trim()
}

function seedReuse(runDir) {
  const checkout = join(runDir, 'checkout')
  mkdirSync(checkout, { recursive: true })
  git(checkout, ['init', '-q'])
  git(checkout, ['config', 'user.email', 'qa@example.test'])
  git(checkout, ['config', 'user.name', 'QA'])
  writeFileSync(join(checkout, 'README.md'), 'source\n')
  git(checkout, ['add', '.'])
  git(checkout, ['commit', '-qm', 'source'])
  const evidence = {
    version: 'wdio-page-object-reuse/v1',
    sourceRevision: git(checkout, ['rev-parse', 'HEAD']),
    newPageObjectFiles: [],
    operations: [],
  }
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'source_inventory.json'), JSON.stringify({
    checkout_root: checkout,
    wdio_paths: [],
  }))
  writeFileSync(reuseEvidencePath(runDir), JSON.stringify(evidence))
  return { checkout, evidence }
}

function reuseOf(runDir) {
  return JSON.parse(readFileSync(reuseEvidencePath(runDir), 'utf8'))
}

function taskFor(overrides = {}) {
  return {
    env: 'pq2sm',
    env_url: ENV_URLS.pq2sm,
    automation_user: 'tqmsuser',
    plan_digest: null,
    plan_approval: null,
    ...overrides,
  }
}

function parsedFor(overrides = {}) {
  return { feature: 'BCIN-9122', approvePlan: false, ...overrides }
}

describe('confirmPlan', () => {
  let runDir
  const contract = loadContractFixture('tc-shape')
  const digest = contractDigest(contract)

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-confirm-plan-'))
    seedReuse(runDir)
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes work/automation_plan.md from the seeded contract and halts with the contract digest', async () => {
    seedContract(runDir, contract)
    const task = taskFor()
    const parsed = parsedFor()
    const result = await confirmPlan({ runDir, parsed, task })
    const written = readFileSync(automationPlanPath(runDir), 'utf8')
    const expected = renderAutomationPlan({ contract, reuseEvidence: reuseOf(runDir), task, parsed })
    expect(written).toBe(expected)
    expect(result.status).toBe('halt')
    expect(result.digest).toBe(digest)
    expect(result.digest).not.toBe(planDigest(written))
    expect(result.task.plan_digest).toBe(digest)
    expect(result.task.plan_reuse_digest).toBe(reuseEvidenceDigest(
      JSON.parse(readFileSync(reuseEvidencePath(runDir), 'utf8')),
    ))
    expect(result.task.plan_approval).toBeNull()
    expect(task.plan_digest).toBeNull()
    expect(written).toContain('TC81200_1')
    expect(written).toContain('reportSqlView.config.xml')
  })

  it('uses the same contract digest regardless of JSON key order', async () => {
    seedContract(runDir, reverseKeys(contract))
    const result = await confirmPlan({
      runDir,
      parsed: parsedFor(),
      task: taskFor(),
    })
    expect(result.status).toBe('halt')
    expect(result.digest).toBe(digest)
  })

  it('rewrites stale markdown from the contract; --approve-plan still attests the contract digest', async () => {
    seedContract(runDir, contract)
    const flipped = '# flipped projection\n'
    seedMarkdown(runDir, flipped)
    const task = taskFor()
    const parsed = parsedFor()
    const expected = renderAutomationPlan({ contract, reuseEvidence: reuseOf(runDir), task, parsed })
    const halted = await confirmPlan({ runDir, parsed, task })
    expect(readFileSync(automationPlanPath(runDir), 'utf8')).toBe(expected)
    expect(halted.status).toBe('halt')
    expect(halted.digest).toBe(digest)
    expect(halted.planMarkdown).toBe(expected)
    expect(halted.digest).not.toBe(planDigest(expected))

    const approved = await confirmPlan({
      runDir,
      parsed: parsedFor({ approvePlan: true }),
      task: halted.task,
    })
    expect(approved.status).toBe('approved')
    expect(approved.digest).toBe(digest)
    expect(approved.task.plan_approval).toEqual({
      approved: true,
      digest,
      reuse_digest: approved.reuseDigest,
      approved_at: approved.task.plan_approval.approved_at,
    })
    expect(readFileSync(automationPlanPath(runDir), 'utf8')).toBe(expected)
  })

  it('clears approval and re-halts when a contract field mutates', async () => {
    const mutated = cloneJson(contract)
    mutated.suite_slug = 'other-suite'
    mutated.head = 'codex/bcin-9122-other-suite'
    mutated.ci = { ...mutated.ci, head: mutated.head }
    seedContract(runDir, mutated)
    const originalDigest = digest
    const result = await confirmPlan({
      runDir,
      parsed: parsedFor({ approvePlan: true }),
      task: taskFor({
        plan_digest: originalDigest,
        plan_approval: {
          approved: true,
          digest: originalDigest,
          approved_at: '2026-08-26T00:00:00.000Z',
        },
      }),
    })
    expect(result.status).toBe('halt')
    expect(result.digest).toBe(contractDigest(mutated))
    expect(result.digest).not.toBe(originalDigest)
    expect(result.task.plan_digest).toBe(result.digest)
    expect(result.task.plan_approval).toBeNull()
  })

  it('keeps frozen approval when contract bytes are unchanged and rewrites stale markdown', async () => {
    seedContract(runDir, contract)
    seedMarkdown(runDir, '# flipped projection\n')
    const task = taskFor({
      plan_digest: digest,
      plan_reuse_digest: reuseEvidenceDigest(reuseOf(runDir)),
      plan_approval: {
        approved: true,
        digest,
        reuse_digest: reuseEvidenceDigest(reuseOf(runDir)),
        approved_at: '2026-08-26T00:00:00.000Z',
      },
    })
    const parsed = parsedFor()
    const expected = renderAutomationPlan({ contract, reuseEvidence: reuseOf(runDir), task, parsed })
    const result = await confirmPlan({ runDir, parsed, task })
    expect(result.status).toBe('frozen')
    expect(result.digest).toBe(digest)
    expect(result.task.plan_approval.approved).toBe(true)
    expect(result.task.plan_approval.digest).toBe(digest)
    expect(readFileSync(automationPlanPath(runDir), 'utf8')).toBe(expected)
  })

  it('returns invalid when the contract JSON no longer validates', async () => {
    const invalid = cloneJson(contract)
    invalid.notes = 'operator scribble'
    seedContract(runDir, invalid)
    const result = await confirmPlan({
      runDir,
      parsed: parsedFor({ approvePlan: true }),
      task: taskFor({ plan_digest: digest }),
    })
    expect(result.status).toBe('invalid')
    expect(result.errors).toEqual(['unknown contract keys: notes'])
    expect(result.task.plan_digest).toBe(digest)
  })

  it('throws when ledger/automation_contract.json is missing', async () => {
    await expect(confirmPlan({
      runDir,
      parsed: parsedFor(),
      task: taskFor(),
    })).rejects.toThrow(/automation contract is required/)
  })

  it('projects extract skips into work/automation_plan.md without changing the digest', async () => {
    seedContract(runDir, contract)
    const skips = [{
      change_id: 'PR-13466',
      surface: 'iServer',
      reason: 'iServer is not Library; qa-wdio-author authors Library WDIO only',
    }]
    await writeExtract(runDir, contract, skips)
    const task = taskFor()
    const parsed = parsedFor()
    const result = await confirmPlan({ runDir, parsed, task })
    const written = readFileSync(automationPlanPath(runDir), 'utf8')
    expect(written).toContain(
      '`PR-13466` `iServer`: iServer is not Library; qa-wdio-author authors Library WDIO only',
    )
    expect(written).toContain('## Skips')
    expect(result.digest).toBe(digest)
    expect(result.digest).not.toBe(planDigest(written))
  })

  it('does not read bind_map.json', async () => {
    seedContract(runDir, contract)
    const result = await confirmPlan({
      runDir,
      parsed: parsedFor(),
      task: taskFor(),
    })
    expect(result.status).toBe('halt')
    expect(() => readFileSync(join(runDir, 'bind_map.json'), 'utf8')).toThrow()
  })

  it('does not approve when --plan-feedback is set even with a matching digest', async () => {
    seedContract(runDir, contract)
    const result = await confirmPlan({
      runDir,
      parsed: parsedFor({
        approvePlan: true,
        planFeedback: '/tmp/feedback.md',
      }),
      task: taskFor({ plan_digest: digest }),
    })
    expect(result.status).toBe('halt')
    expect(result.digest).toBe(digest)
    expect(result.task.plan_approval).toBeNull()
    expect(result.task.plan_digest).toBe(digest)
  })

  it('blocks plan approval without reusable page-object evidence', async () => {
    seedContract(runDir, contract)
    rmSync(reuseEvidencePath(runDir))
    const result = await confirmPlan({
      runDir,
      parsed: parsedFor({ approvePlan: true }),
      task: taskFor({ plan_digest: digest }),
    })
    expect(result.status).toBe('invalid')
    expect(result.errors.join('\n')).toMatch(/page_object_reuse\.json.*required/)
  })

  it('editing reuse evidence after display blocks initial approval', async () => {
    seedContract(runDir, contract)
    const displayed = await confirmPlan({ runDir, parsed: parsedFor(), task: taskFor() })
    const evidence = JSON.parse(readFileSync(reuseEvidencePath(runDir), 'utf8'))
    const checkout = join(runDir, 'checkout')
    writeFileSync(join(checkout, 'README.md'), 'new source epoch\n')
    git(checkout, ['add', '.'])
    git(checkout, ['commit', '-qm', 'new source'])
    evidence.sourceRevision = git(checkout, ['rev-parse', 'HEAD'])
    writeFileSync(reuseEvidencePath(runDir), JSON.stringify(evidence))

    const result = await confirmPlan({
      runDir,
      parsed: parsedFor({ approvePlan: true }),
      task: displayed.task,
    })
    expect(result.status).toBe('halt')
    expect(result.task.plan_approval).toBeNull()
    expect(result.task.plan_reuse_digest).not.toBe(displayed.task.plan_reuse_digest)
  })

  it('changing reuse evidence invalidates frozen approval', async () => {
    seedContract(runDir, contract)
    const displayed = await confirmPlan({ runDir, parsed: parsedFor(), task: taskFor() })
    const approved = await confirmPlan({
      runDir,
      parsed: parsedFor({ approvePlan: true }),
      task: displayed.task,
    })
    const evidence = JSON.parse(readFileSync(reuseEvidencePath(runDir), 'utf8'))
    const checkout = join(runDir, 'checkout')
    writeFileSync(join(checkout, 'README.md'), 'changed after approval\n')
    git(checkout, ['add', '.'])
    git(checkout, ['commit', '-qm', 'changed source'])
    evidence.sourceRevision = git(checkout, ['rev-parse', 'HEAD'])
    writeFileSync(reuseEvidencePath(runDir), JSON.stringify(evidence))

    const result = await confirmPlan({ runDir, parsed: parsedFor(), task: approved.task })
    expect(result.status).toBe('halt')
    expect(result.task.plan_approval).toBeNull()
  })
})

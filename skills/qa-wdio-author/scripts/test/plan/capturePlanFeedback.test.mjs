import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { UsageError } from '../../lib/cli/parseArgs.mjs'
import {
  automationPlanPath,
  contractDraftPath,
  contractPath,
  historyContractPath,
  historyPlanPath,
  planFeedbackMarkdownPath,
  planFeedbackMetaPath,
} from '../../lib/contract/paths.mjs'
import { capturePlanFeedback, missingPathFallback } from '../../lib/plan/capturePlanFeedback.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const FEATURE = 'BCIN-9122'
const CONTRACT = loadContractFixture('v2-actionable')
const PLAN_MD = '# Automation plan — revision 0\n'
const FEEDBACK_R1 = 'Add a cache-revisit case.\n'
const FEEDBACK_R2 = 'Also cover subset/cube timestamps.\n'

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

function haltedTask(overrides = {}) {
  return {
    feature: FEATURE,
    plan_digest: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    plan_reuse_digest: 'sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    plan_approval: {
      approved: true,
      digest: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      approved_at: '2026-08-31T00:00:00.000Z',
    },
    analyze_attempt: 2,
    stages: {
      analyze: { status: 'completed', started_at: 't0', completed_at: 't1' },
      plan: { status: 'halted', started_at: 't2', completed_at: null },
    },
    ...overrides,
  }
}

function seedRun(runDir) {
  mkdirSync(join(runDir, 'ledger'), { recursive: true })
  mkdirSync(join(runDir, 'work'), { recursive: true })
  writeFileSync(contractPath(runDir), `${JSON.stringify(CONTRACT, null, 2)}\n`)
  writeFileSync(automationPlanPath(runDir), PLAN_MD)
  writeFileSync(contractDraftPath(runDir), `${JSON.stringify(CONTRACT, null, 2)}\n`)
}

function writeFeedback(dir, name, text) {
  const path = join(dir, name)
  writeFileSync(path, text)
  return path
}

const throwsUsage = async (input) => {
  try {
    await capturePlanFeedback(input)
    throw new Error('expected UsageError')
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError)
    expect(error.code).toBe(1)
    return error
  }
}

describe('missingPathFallback', () => {
  it('returns the fallback only for ENOENT and rethrows any other error', () => {
    expect(missingPathFallback({ code: 'ENOENT' })).toBeUndefined()
    expect(missingPathFallback({ code: 'ENOENT' }, [])).toEqual([])
    const access = Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' })
    expect(() => missingPathFallback(access, [])).toThrow(access)
    const perm = Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' })
    expect(() => missingPathFallback(perm)).toThrow(perm)
  })
})

describe('capturePlanFeedback', () => {
  let runDir
  let filesDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-plan-feedback-'))
    filesDir = mkdtempSync(join(tmpdir(), 'qa-wdio-feedback-src-'))
    seedRun(runDir)
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(filesDir, { recursive: true, force: true })
  })

  it('is a no-op when --plan-feedback is omitted', async () => {
    const task = haltedTask()
    const result = await capturePlanFeedback({
      runDir,
      parsed: {},
      task,
    })
    expect(result.captured).toBe(false)
    expect(result.idempotent).toBe(false)
    expect(result.task).toBe(task)
    expect(existsSync(planFeedbackMarkdownPath(runDir, 1))).toBe(false)
  })

  it('archives the prior contract and writes verbatim r1 artifacts', async () => {
    const sourcePath = writeFeedback(filesDir, 'r1.md', FEEDBACK_R1)
    const task = haltedTask()
    const result = await capturePlanFeedback({
      runDir,
      parsed: { planFeedback: sourcePath },
      task,
    })
    expect(result.captured).toBe(true)
    expect(result.idempotent).toBe(false)
    expect(result.round).toBe(1)
    expect(readFileSync(planFeedbackMarkdownPath(runDir, 1), 'utf8')).toBe(FEEDBACK_R1)
    const meta = JSON.parse(readFileSync(planFeedbackMetaPath(runDir, 1), 'utf8'))
    expect(meta).toEqual({
      round: 1,
      source_path: sourcePath,
      sha256: sha256(FEEDBACK_R1),
      captured_at: meta.captured_at,
      byte_length: Buffer.byteLength(FEEDBACK_R1, 'utf8'),
    })
    expect(meta).not.toHaveProperty('password')
    expect(Object.keys(meta).sort()).toEqual([
      'byte_length',
      'captured_at',
      'round',
      'sha256',
      'source_path',
    ].sort())
    expect(readFileSync(historyContractPath(runDir, 1), 'utf8')).toBe(
      `${JSON.stringify(CONTRACT, null, 2)}\n`,
    )
    expect(readFileSync(historyPlanPath(runDir, 1), 'utf8')).toBe(PLAN_MD)
    expect(existsSync(contractPath(runDir))).toBe(false)
    expect(existsSync(contractDraftPath(runDir))).toBe(false)
    expect(result.task.plan_approval).toBeNull()
    expect(result.task.plan_digest).toBeNull()
    expect(result.task.plan_reuse_digest).toBeNull()
    expect(result.task.plan_feedback_round).toBe(1)
    expect(result.task.analyze_attempt).toBe(0)
    expect(result.task.stages.analyze.status).toBe('pending')
    expect(result.task.stages.plan.status).toBe('pending')
    expect(task.plan_digest).toBe(
      'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    )
    expect(task.plan_approval.approved).toBe(true)
  })

  it('replays the same feedback bytes without writing r2 or re-archiving', async () => {
    const sourcePath = writeFeedback(filesDir, 'r1.md', FEEDBACK_R1)
    const first = await capturePlanFeedback({
      runDir,
      parsed: { planFeedback: sourcePath },
      task: haltedTask(),
    })
    writeFileSync(contractPath(runDir), `${JSON.stringify({ ...CONTRACT, suite_slug: 'rev-1' }, null, 2)}\n`)
    const replay = await capturePlanFeedback({
      runDir,
      parsed: { planFeedback: sourcePath },
      task: first.task,
    })
    expect(replay.captured).toBe(true)
    expect(replay.idempotent).toBe(true)
    expect(replay.round).toBe(1)
    expect(existsSync(planFeedbackMarkdownPath(runDir, 2))).toBe(false)
    expect(existsSync(historyContractPath(runDir, 2))).toBe(false)
    expect(JSON.parse(readFileSync(contractPath(runDir), 'utf8')).suite_slug).toBe('rev-1')
    expect(replay.task).toBe(first.task)
  })

  it('writes r2 and history/r2 for a second distinct human round', async () => {
    const firstPath = writeFeedback(filesDir, 'r1.md', FEEDBACK_R1)
    const first = await capturePlanFeedback({
      runDir,
      parsed: { planFeedback: firstPath },
      task: haltedTask(),
    })
    const revised = { ...CONTRACT, suite_slug: 'rev-1' }
    writeFileSync(contractPath(runDir), `${JSON.stringify(revised, null, 2)}\n`)
    writeFileSync(automationPlanPath(runDir), '# Automation plan — revision 1\n')
    writeFileSync(contractDraftPath(runDir), `${JSON.stringify(revised, null, 2)}\n`)
    const secondPath = writeFeedback(filesDir, 'r2.md', FEEDBACK_R2)
    const second = await capturePlanFeedback({
      runDir,
      parsed: { planFeedback: secondPath },
      task: haltedTask({
        ...first.task,
        plan_digest: 'sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        stages: {
          analyze: { status: 'completed', started_at: 't3', completed_at: 't4' },
          plan: { status: 'halted', started_at: 't5', completed_at: null },
        },
      }),
    })
    expect(second.round).toBe(2)
    expect(second.idempotent).toBe(false)
    expect(readFileSync(planFeedbackMarkdownPath(runDir, 2), 'utf8')).toBe(FEEDBACK_R2)
    expect(JSON.parse(readFileSync(historyContractPath(runDir, 2), 'utf8')).suite_slug).toBe('rev-1')
    expect(readFileSync(historyPlanPath(runDir, 2), 'utf8')).toBe('# Automation plan — revision 1\n')
    expect(JSON.parse(readFileSync(historyContractPath(runDir, 1), 'utf8')).suite_slug)
      .toBe(CONTRACT.suite_slug)
    expect(existsSync(contractPath(runDir))).toBe(false)
    expect(second.task.plan_feedback_round).toBe(2)
    expect(second.task.analyze_attempt).toBe(0)
  })

  it('is usage for an empty file and does not archive', async () => {
    const sourcePath = writeFeedback(filesDir, 'empty.md', '   \n')
    await throwsUsage({
      runDir,
      parsed: { planFeedback: sourcePath },
      task: haltedTask(),
    })
    expect(existsSync(planFeedbackMarkdownPath(runDir, 1))).toBe(false)
    expect(existsSync(historyContractPath(runDir, 1))).toBe(false)
    expect(existsSync(contractPath(runDir))).toBe(true)
  })

  it('is usage for a missing file and does not archive', async () => {
    await throwsUsage({
      runDir,
      parsed: { planFeedback: join(filesDir, 'missing.md') },
      task: haltedTask(),
    })
    expect(existsSync(planFeedbackMarkdownPath(runDir, 1))).toBe(false)
    expect(existsSync(contractPath(runDir))).toBe(true)
  })
})

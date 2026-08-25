import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { STAGE_ORDER } from '../../lib/pipeline/stagePipeline.mjs'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { planDigest } from '../../lib/plan/planDigest.mjs'
import { createGitOrigin } from '../author/fixtures/gitOrigin.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAN_FIXTURES = join(HERE, '..', 'inputs', 'fixtures')
const BIND_FIXTURE = join(HERE, '..', 'bind', 'fixtures', 'valid-bind-map.json')

const GUIDS = Object.freeze([
  '0123456789ABCDEF0123456789ABCDEF',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
])

const laterAfterAuthor = STAGE_ORDER.filter(
  (stage) => !['init', 'inputs', 'bind', 'plan', 'author'].includes(stage),
)

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function readJsonl(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function lifecycle(runDir) {
  return readJsonl(join(runDir, COST_EVENTS_FILENAME))
    .filter((event) => event.kind === 'start' || event.kind === 'end')
    .map((event) => `${event.stage}:${event.kind}`)
}

function digestLine(text) {
  const match = String(text).match(/PLAN_DIGEST: (sha256:[a-f0-9]{64})/)
  expect(match, `PLAN_DIGEST in:\n${text}`).toBeTruthy()
  return match[1]
}

function copyPlan(dir) {
  const dest = join(dir, 'qa_plan_final.md')
  copyFileSync(join(PLAN_FIXTURES, 'qa_plan_with_scenario-26.md'), dest)
  return dest
}

function throughBindArgv(mainRoot) {
  return [
    'BCED-5250',
    '--qa-plan', copyPlan(mainRoot),
    '--automation-user', 'eligible',
    '--ineligible-user', 'hidden',
    '--bind-map', BIND_FIXTURE,
  ]
}

describe('Stage 3 digest-bound plan approval (A2, A3, A4)', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s3-plan-'))
    origin = createGitOrigin()
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  const envFor = () => ({
    ...process.env,
    QA_SKILLS_MAIN_ROOT: mainRoot,
    WEB_DOSSIER_ROOT: origin.originRoot,
    QA_WDIO_WORKTREE: origin.worktreePath,
    TEST_SPAWN_OUTPUT_MODE: '',
  })

  it('A2: halt writes digest-bound plan, matching --approve-plan completes plan and enters author', async () => {
    const first = await runSkill({ argv: throughBindArgv(mainRoot), env: envFor() })
    expect(first.exitCode).toBe(5)
    expect(first.haltText).toContain('HALT_REASON: plan-unconfirmed')
    expect(first.haltText).toMatch(/^PLAN_DIGEST: sha256:[a-f0-9]{64}$/m)
    expect(isOperatorAskHalt(first.haltText)).toBe(true)

    const planPath = join(first.runDir, 'automation_plan.md')
    expect(existsSync(planPath)).toBe(true)
    const planBytes = readFileSync(planPath, 'utf8')
    const digest = planDigest(planBytes)
    expect(digestLine(first.haltText)).toBe(digest)

    const haltFile = readFileSync(join(first.runDir, 'halt_plan.md'), 'utf8')
    expect(haltFile).toContain(`PLAN_DIGEST: ${digest}`)
    expect(haltFile).toContain('# Automation plan')
    expect(isOperatorAskHalt(haltFile)).toBe(true)

    for (const guid of GUIDS) expect(planBytes).not.toContain(guid)
    expect(planBytes).not.toMatch(/password=\S/)
    expect(planBytes).toContain('job name is later')
    expect(planBytes).not.toMatch(/--ci-job\s+\S/)
    expect(existsSync(join(first.runDir, 'plan_digest.json'))).toBe(false)

    const haltedTask = readJson(join(first.runDir, 'task.json'))
    expect(haltedTask.plan_digest).toBe(digest)
    expect(haltedTask.plan_approval?.approved).not.toBe(true)
    expect(haltedTask.stages.plan.status).toBe('halted')
    expect(JSON.stringify(haltedTask)).not.toMatch(/"password"/i)
    expect(lifecycle(first.runDir)).toEqual([
      'init:start',
      'init:end',
      'inputs:start',
      'inputs:end',
      'bind:start',
      'bind:end',
      'plan:start',
    ])

    const second = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(second.exitCode).toBe(0)
    expect(second.stdout).toContain('SPAWN_MANIFEST:')
    expect(second.haltText).not.toContain('HALT_REASON: plan-unconfirmed')
    expect(second.haltText).toBe('')

    const approved = readJson(join(first.runDir, 'task.json'))
    expect(approved.plan_approval.approved).toBe(true)
    expect(approved.plan_approval.digest).toBe(digest)
    expect(approved.plan_digest).toBe(digest)
    expect(approved.plan_approval.approved_at).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    )
    expect(approved.stages.plan.status).toBe('completed')
    expect(approved.stages.author.status).toBe('in_progress')
    expect(approved.overall_status).not.toBe('blocked')
    expect(approved.overall_status).toBe('in_progress')
    for (const stage of laterAfterAuthor) {
      expect(approved.stages[stage].status).toBe('pending')
    }
    expect(lifecycle(first.runDir)).toEqual([
      'init:start',
      'init:end',
      'inputs:start',
      'inputs:end',
      'bind:start',
      'bind:end',
      'plan:start',
      'plan:end',
      'author:start',
    ])
    expect(readFileSync(planPath, 'utf8')).toBe(planBytes)
  })

  it('A3: flipping a plan byte re-halts with a new digest and does not consume approval', async () => {
    const first = await runSkill({ argv: throughBindArgv(mainRoot), env: envFor() })
    expect(first.exitCode).toBe(5)
    const originalDigest = digestLine(first.haltText)
    const planPath = join(first.runDir, 'automation_plan.md')
    const original = readFileSync(planPath)
    const flipped = Buffer.from(original)
    flipped[0] = flipped[0] === 0x23 ? 0x24 : 0x23
    writeFileSync(planPath, flipped)
    const flippedText = flipped.toString('utf8')
    const flippedDigest = planDigest(flippedText)
    expect(flippedDigest).not.toBe(originalDigest)

    const second = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(second.exitCode).toBe(5)
    expect(second.haltText).toContain('HALT_REASON: plan-unconfirmed')
    expect(digestLine(second.haltText)).toBe(flippedDigest)
    expect(digestLine(readFileSync(join(first.runDir, 'halt_plan.md'), 'utf8'))).toBe(flippedDigest)
    expect(readFileSync(planPath)).toEqual(flipped)

    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.plan_digest).toBe(flippedDigest)
    expect(task.plan_approval).not.toEqual(expect.objectContaining({ approved: true }))
    expect(task.plan_approval?.approved).not.toBe(true)
    expect(task.stages.plan.status).toBe('halted')
  })

  it('post-approval rewrite plus --approve-plan re-halts instead of usage 1', async () => {
    const first = await runSkill({ argv: throughBindArgv(mainRoot), env: envFor() })
    const approved = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(approved.exitCode).toBe(0)
    const planPath = join(first.runDir, 'automation_plan.md')
    const original = readFileSync(planPath)
    const flipped = Buffer.from(original)
    flipped[0] = flipped[0] === 0x23 ? 0x24 : 0x23
    writeFileSync(planPath, flipped)
    const third = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(third.exitCode).toBe(5)
    expect(third.stderr).not.toMatch(/only accepted on the plan-unconfirmed halt/)
    expect(third.haltText).toContain('HALT_REASON: plan-unconfirmed')
    expect(digestLine(third.haltText)).toBe(planDigest(flipped.toString('utf8')))
    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.plan_approval?.approved).not.toBe(true)
    expect(task.stages.plan.status).toBe('halted')
  })

  it('A4: --approve-plan on a run still in inputs is usage 1 and never writes the plan', async () => {
    const minted = await runSkill({ argv: ['BCED-5250'], env: envFor() })
    expect(minted.exitCode).toBe(5)
    expect(minted.haltText).toContain('HALT_REASON: inputs-unconfirmed')

    const second = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', minted.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(second.exitCode).toBe(1)
    expect(second.stderr).toMatch(/--approve-plan/)
    expect(existsSync(join(minted.runDir, 'automation_plan.md'))).toBe(false)
    expect(readJson(join(minted.runDir, 'task.json')).stages.plan.status).toBe('pending')
  })
})

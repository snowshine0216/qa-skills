import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { GENERIC_V2_STAGE_ORDER } from '../../lib/pipeline/stagePipeline.mjs'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import {
  automationPlanPath,
  contractDigest,
  contractPath,
} from '../../lib/contract/paths.mjs'
import { planDigest } from '../../lib/plan/planDigest.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { createGitOrigin, seedHookStatusInstaller } from '../author/fixtures/gitOrigin.mjs'
import {
  pipelineEnv,
  seedSqlViewOrigin,
  sqlViewArgv,
  throughAnalyze,
} from '../pipeline/throughAnalyze.mjs'

const GUIDS = Object.freeze([
  '0123456789ABCDEF0123456789ABCDEF',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
  'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
])

const laterAfterAuthor = GENERIC_V2_STAGE_ORDER.filter(
  (stage) => !['init', 'inputs', 'analyze', 'plan', 'bind', 'author'].includes(stage),
)

const TC_DRAFT = loadContractFixture('tc-shape')
const TC_DIGEST = contractDigest(TC_DRAFT)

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

describe('Stage 2 digest-bound plan approval (A2)', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s2-plan-'))
    origin = createGitOrigin()
    seedSqlViewOrigin(origin.originRoot)
    seedHookStatusInstaller(origin.originRoot)
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  const envFor = () => pipelineEnv({ mainRoot, origin })

  async function haltPlan() {
    return throughAnalyze({
      runSkill,
      argv: sqlViewArgv(mainRoot),
      env: envFor(),
      draft: TC_DRAFT,
    })
  }

  it('A2: analyze spawn then plan-unconfirmed; matching --approve-plan completes plan and bind not_applicable', async () => {
    const first = await haltPlan()
    expect(first.exitCode).toBe(5)
    expect(first.haltText).toContain('HALT_REASON: plan-unconfirmed')
    expect(first.haltText).toMatch(/^PLAN_DIGEST: sha256:[a-f0-9]{64}$/m)
    expect(isOperatorAskHalt(first.haltText)).toBe(true)

    const planPath = automationPlanPath(first.runDir)
    expect(existsSync(planPath)).toBe(true)
    expect(existsSync(join(first.runDir, 'automation_plan.md'))).toBe(false)
    const planBytes = readFileSync(planPath, 'utf8')
    expect(digestLine(first.haltText)).toBe(TC_DIGEST)
    expect(digestLine(first.haltText)).toBe(contractDigest(readJson(contractPath(first.runDir))))
    expect(digestLine(first.haltText)).not.toBe(planDigest(planBytes))

    const haltFile = readFileSync(join(first.runDir, 'halt_plan.md'), 'utf8')
    expect(haltFile).toContain(`PLAN_DIGEST: ${TC_DIGEST}`)
    expect(haltFile).toContain('# Automation plan')
    expect(isOperatorAskHalt(haltFile)).toBe(true)

    for (const guid of GUIDS) expect(planBytes).not.toContain(guid)
    expect(planBytes).not.toMatch(/password=\S/)
    expect(planBytes).toContain('TC81200_1')
    expect(planBytes).toContain('reportSqlView.config.xml')
    expect(existsSync(join(first.runDir, 'plan_digest.json'))).toBe(false)
    expect(existsSync(join(first.runDir, 'bind_map.json'))).toBe(false)

    const haltedTask = readJson(join(first.runDir, 'task.json'))
    expect(haltedTask.plan_digest).toBe(TC_DIGEST)
    expect(haltedTask.plan_approval?.approved).not.toBe(true)
    expect(haltedTask.stages.analyze.status).toBe('completed')
    expect(haltedTask.stages.plan.status).toBe('halted')
    expect(haltedTask.stages.bind.status).toBe('pending')
    expect(JSON.stringify(haltedTask)).not.toMatch(/"password"/i)
    expect(lifecycle(first.runDir)).toEqual([
      'init:start',
      'init:end',
      'inputs:start',
      'inputs:end',
      'analyze:start',
      'analyze:end',
      'plan:start',
    ])

    const second = await runSkill({
      argv: ['BCIN-9122', '--resume', '--run-id', first.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(second.exitCode).toBe(0)
    expect(second.stdout).toContain('SPAWN_MANIFEST:')
    expect(second.haltText).not.toContain('HALT_REASON: plan-unconfirmed')
    expect(second.haltText).toBe('')
    expect(existsSync(join(first.runDir, 'bind_map.json'))).toBe(false)
    expect(existsSync(join(first.runDir, 'halt_bind.md'))).toBe(false)

    const approved = readJson(join(first.runDir, 'task.json'))
    expect(approved.plan_approval.approved).toBe(true)
    expect(approved.plan_approval.digest).toBe(TC_DIGEST)
    expect(approved.plan_digest).toBe(TC_DIGEST)
    expect(approved.plan_approval.approved_at).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    )
    expect(approved.stages.plan.status).toBe('completed')
    expect(approved.stages.bind.status).toBe('completed')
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
      'analyze:start',
      'analyze:end',
      'plan:start',
      'plan:end',
      'bind:start',
      'bind:end',
      'author:start',
    ])
    expect(readFileSync(planPath, 'utf8')).toBe(planBytes)
  })

  it('markdown flip does not invalidate approval; matching --approve-plan still attests the contract', async () => {
    const first = await haltPlan()
    expect(first.exitCode).toBe(5)
    const planPath = automationPlanPath(first.runDir)
    const original = readFileSync(planPath)
    const flipped = Buffer.from(original)
    flipped[0] = flipped[0] === 0x23 ? 0x24 : 0x23
    writeFileSync(planPath, flipped)
    const flippedText = flipped.toString('utf8')
    expect(contractDigest({ markdown: flippedText })).not.toBe(TC_DIGEST)

    const second = await runSkill({
      argv: ['BCIN-9122', '--resume', '--run-id', first.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(second.exitCode).toBe(0)
    expect(second.stdout).toContain('SPAWN_MANIFEST:')
    expect(digestLine(readFileSync(join(first.runDir, 'halt_plan.md'), 'utf8'))).toBe(TC_DIGEST)
    expect(readFileSync(planPath)).toEqual(original)

    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.plan_digest).toBe(TC_DIGEST)
    expect(task.plan_approval.approved).toBe(true)
    expect(task.plan_approval.digest).toBe(TC_DIGEST)
    expect(task.stages.plan.status).toBe('completed')
  })

  it('JSON mutation of the contract invalidates approval and re-halts with a new digest', async () => {
    const first = await haltPlan()
    const mutated = cloneJson(readJson(contractPath(first.runDir)))
    mutated.suite_slug = 'other-suite'
    mutated.head = 'codex/bcin-9122-other-suite'
    mutated.ci = { ...mutated.ci, head: mutated.head }
    writeFileSync(contractPath(first.runDir), `${JSON.stringify(mutated, null, 2)}\n`)
    const mutatedDigest = contractDigest(mutated)
    expect(mutatedDigest).not.toBe(TC_DIGEST)

    const second = await runSkill({
      argv: ['BCIN-9122', '--resume', '--run-id', first.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(second.exitCode).toBe(5)
    expect(second.haltText).toContain('HALT_REASON: plan-unconfirmed')
    expect(digestLine(second.haltText)).toBe(mutatedDigest)
    expect(digestLine(readFileSync(join(first.runDir, 'halt_plan.md'), 'utf8'))).toBe(mutatedDigest)

    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.plan_digest).toBe(mutatedDigest)
    expect(task.plan_approval?.approved).not.toBe(true)
    expect(task.stages.plan.status).toBe('halted')
  })

  it('invalid contract JSON does not mark plan completed', async () => {
    const first = await haltPlan()
    const invalid = cloneJson(readJson(contractPath(first.runDir)))
    invalid.notes = 'operator scribble'
    writeFileSync(contractPath(first.runDir), `${JSON.stringify(invalid, null, 2)}\n`)

    const second = await runSkill({
      argv: ['BCIN-9122', '--resume', '--run-id', first.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(second.exitCode).toBe(5)
    expect(second.haltText).toContain('HALT_REASON: plan-unconfirmed')
    expect(second.haltText).toContain('unknown contract keys: notes')
    expect(second.stderr).not.toMatch(/only accepted on the plan-unconfirmed halt/)
    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.plan_approval?.approved).not.toBe(true)
    expect(task.stages.plan.status).toBe('halted')
  })

  it('A4: --approve-plan on a run still in inputs is usage 1 and never writes the plan', async () => {
    const minted = await runSkill({ argv: ['BCIN-9122'], env: envFor() })
    expect(minted.exitCode).toBe(5)
    expect(minted.haltText).toContain('HALT_REASON: inputs-unconfirmed')

    const second = await runSkill({
      argv: ['BCIN-9122', '--resume', '--run-id', minted.runId, '--approve-plan'],
      env: envFor(),
    })
    expect(second.exitCode).toBe(1)
    expect(second.stderr).toMatch(/--approve-plan/)
    expect(existsSync(automationPlanPath(minted.runDir))).toBe(false)
    expect(existsSync(join(minted.runDir, 'automation_plan.md'))).toBe(false)
    expect(readJson(join(minted.runDir, 'task.json')).stages.plan.status).toBe('pending')
  })
})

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
import { readJson } from '../../../../../lib/json-io.mjs'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import {
  automationPlanPath,
  contractPath,
  historyContractPath,
  historyPlanPath,
  planFeedbackMarkdownPath,
  planFeedbackMetaPath,
} from '../../lib/contract/paths.mjs'
import { withSourceRequirements, withAction } from './fixtures/feedbackContracts.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { historicalInput } from './historicalInput.mjs'
import { writeDraft } from '../analyze/writeDraft.mjs'
import { writeSourceRequirements } from '../analyze/writeSourceRequirements.mjs'
import { createGitOrigin } from '../author/fixtures/gitOrigin.mjs'
import { writeReuseEvidence } from '../analyze/writeReuseEvidence.mjs'
import {
  isSpawnStdout,
  pipelineEnv,
  seedSqlViewOrigin,
  sqlViewArgv,
} from './throughAnalyze.mjs'

const FEATURE = 'BCIN-9122'
const V2 = loadContractFixture('v2-actionable')
const FEEDBACK_R1 = 'Add a cache-revisit case.\n'
const FEEDBACK_R2 = 'Also cover subset/cube timestamps.\n'
const ACTION_R1 = 'Revisit the cached report and confirm Last Updated'
const ACTION_R2 = 'Execute a subset/cube timestamp check'

function writeFeedback(dir, name, text) {
  const path = join(dir, name)
  writeFileSync(path, text)
  return path
}

describe('plan feedback revision loop', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-plan-feedback-rev-'))
    origin = createGitOrigin()
    seedSqlViewOrigin(origin.originRoot)
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  const envFor = () => pipelineEnv({ mainRoot, origin })

  async function haltAtPlan(draft = V2) {
    const argv = sqlViewArgv(mainRoot)
    const env = envFor()
    const first = await runSkill({ argv, env })
    expect(isSpawnStdout(first)).toBe(true)
    await historicalInput(first.runDir, draft.version)
    const source = await readJson(join(first.runDir, 'context', 'automation_requirements.json'))
    const seeded = withSourceRequirements(draft, source.requirements)
    await writeSourceRequirements(first.runDir, source.requirements)
    await writeDraft(first.runDir, seeded)
    await writeReuseEvidence(first.runDir, origin.originRoot, seeded)
    const halted = await runSkill({
      argv: [FEATURE, '--resume', '--run-id', first.runId],
      env,
    })
    expect(halted.exitCode).toBe(5)
    expect(halted.haltText).toContain('HALT_REASON: plan-unconfirmed')
    return { env, runDir: halted.runDir, runId: halted.runId, seeded }
  }

  async function resumeWithFeedback({ runId, env, path }) {
    return runSkill({
      argv: [FEATURE, '--resume', '--run-id', runId, '--plan-feedback', path],
      env,
    })
  }

  async function promoteRevision({ runDir, runId, env, contract }) {
    await writeDraft(runDir, contract)
    const halted = await runSkill({
      argv: [FEATURE, '--resume', '--run-id', runId],
      env,
    })
    expect(halted.exitCode).toBe(5)
    expect(halted.haltText).toContain('HALT_REASON: plan-unconfirmed')
    return halted
  }

  it('captures two immutable rounds and a third current contract without approving', async () => {
    const { env, runDir, runId, seeded } = await haltAtPlan()
    const original = await readJson(contractPath(runDir))
    const firstPath = writeFeedback(mainRoot, 'feedback-r1.md', FEEDBACK_R1)
    const spawned = await resumeWithFeedback({ runId, env, path: firstPath })
    expect(isSpawnStdout(spawned)).toBe(true)
    expect(spawned.runId).toBe(runId)
    expect(readFileSync(planFeedbackMarkdownPath(runDir, 1), 'utf8')).toBe(FEEDBACK_R1)
    expect(await readJson(historyContractPath(runDir, 1))).toEqual(original)
    expect(existsSync(historyPlanPath(runDir, 1))).toBe(true)
    expect(existsSync(contractPath(runDir))).toBe(false)
    const taskAfterR1 = await readJson(join(runDir, 'task.json'))
    expect(taskAfterR1.plan_approval).toBeNull()
    expect(taskAfterR1.plan_digest).toBeNull()
    expect(taskAfterR1.stages.analyze.status).not.toBe('completed')
    expect(taskAfterR1.analyze_attempt).toBe(1)

    const rev1 = withAction(seeded, ACTION_R1)
    const afterR1 = await promoteRevision({ runDir, runId, env, contract: rev1 })
    expect(afterR1.haltText).not.toMatch(/plan_approval|approved the plan/i)
    expect(await readJson(contractPath(runDir))).toMatchObject({
      selected_cases: [{ procedure: { steps: [{ action: ACTION_R1 }] } }],
    })
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).plan_approval).toBeNull()

    const secondPath = writeFeedback(mainRoot, 'feedback-r2.md', FEEDBACK_R2)
    const spawnedR2 = await resumeWithFeedback({ runId, env, path: secondPath })
    expect(isSpawnStdout(spawnedR2)).toBe(true)
    expect(readFileSync(planFeedbackMarkdownPath(runDir, 2), 'utf8')).toBe(FEEDBACK_R2)
    expect(await readJson(historyContractPath(runDir, 2))).toMatchObject({
      selected_cases: [{ procedure: { steps: [{ action: ACTION_R1 }] } }],
    })
    expect(await readJson(historyContractPath(runDir, 1))).toEqual(original)

    const rev2 = withAction(seeded, ACTION_R2)
    await promoteRevision({ runDir, runId, env, contract: rev2 })
    expect(await readJson(contractPath(runDir))).toMatchObject({
      selected_cases: [{ procedure: { steps: [{ action: ACTION_R2 }] } }],
    })
    expect(existsSync(automationPlanPath(runDir))).toBe(true)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).plan_approval).toBeNull()
    const meta2 = await readJson(planFeedbackMetaPath(runDir, 2))
    expect(meta2).not.toHaveProperty('password')
    expect(meta2.round).toBe(2)
  })

  it('rejects --approve-plan together with --plan-feedback', async () => {
    const { env, runId } = await haltAtPlan()
    const path = writeFeedback(mainRoot, 'feedback.md', FEEDBACK_R1)
    const result = await runSkill({
      argv: [
        FEATURE, '--resume', '--run-id', runId,
        '--approve-plan', '--plan-feedback', path,
      ],
      env,
    })
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(/mutually exclusive/)
  })

  it('rejects --plan-feedback before the plan halt', async () => {
    const argv = sqlViewArgv(mainRoot)
    const env = envFor()
    const path = writeFeedback(mainRoot, 'feedback.md', FEEDBACK_R1)
    const minted = await runSkill({ argv, env })
    expect(isSpawnStdout(minted)).toBe(true)
    const result = await runSkill({
      argv: [FEATURE, '--resume', '--run-id', minted.runId, '--plan-feedback', path],
      env,
    })
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(/--plan-feedback/)
    expect(result.stderr).toMatch(/plan-unconfirmed halt/)
  })

  it('refuses --plan-feedback after author ran and leaves the run untouched (#1199)', async () => {
    const { env, runDir, runId } = await haltAtPlan()
    const taskPath = join(runDir, 'task.json')
    const task = await readJson(taskPath)
    const done = { status: 'completed', started_at: 't', completed_at: 't' }
    const authored = {
      ...task,
      stages: {
        ...task.stages,
        plan: done,
        bind: done,
        author: done,
        local_run: done,
        pr: done,
        ci_job: done,
        ci_run: { status: 'failed', started_at: 't', completed_at: 't', error: 'Jenkins result FAILURE' },
      },
    }
    writeFileSync(taskPath, `${JSON.stringify(authored, null, 2)}\n`)
    const path = writeFeedback(mainRoot, 'feedback.md', FEEDBACK_R1)
    const result = await resumeWithFeedback({ runId, env, path })
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(/author is completed/)
    expect(result.stderr).toMatch(/--supersede-run/)
    expect(existsSync(planFeedbackMarkdownPath(runDir, 1))).toBe(false)
    expect(existsSync(historyContractPath(runDir, 1))).toBe(false)
    expect(existsSync(contractPath(runDir))).toBe(true)
    expect(await readJson(taskPath)).toEqual(authored)
  })

  it('rejects an empty feedback file without archiving', async () => {
    const { env, runDir, runId } = await haltAtPlan()
    const path = writeFeedback(mainRoot, 'empty.md', '  \n')
    const result = await resumeWithFeedback({ runId, env, path })
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(/empty/)
    expect(existsSync(planFeedbackMarkdownPath(runDir, 1))).toBe(false)
    expect(existsSync(historyContractPath(runDir, 1))).toBe(false)
    expect(existsSync(contractPath(runDir))).toBe(true)
  })
})

import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson } from '../../../../../lib/json-io.mjs'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import {
  automationRequirementsPath,
  contractDraftPath,
  contractPath,
  e2eSuggestionsExtractPath,
  historyContractPath,
  historyPlanPath,
  planFeedbackMarkdownPath,
  sourceInventoryPath,
} from '../../lib/contract/paths.mjs'
import { contractValidationPath } from '../../lib/analyze/persistValidation.mjs'
import { plannerManifestPath, plannerPromptSidecarPath } from '../../lib/analyze/buildPlannerManifest.mjs'
import { driveAnalyze } from '../../lib/analyze/driveAnalyze.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { writeDraft } from './writeDraft.mjs'
import { writeExtract } from './writeExtract.mjs'

const CHECKOUT = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'sql-view-checkout',
)
const LIVE_WEB_DOSSIER = '/Users/xuyin/Documents/Repository/web-dossier'
const FEATURE = 'BCIN-9122'
const RUN_ID = '20260826T000000Z-analyze'

function parsedFor(requestText) {
  return {
    feature: FEATURE,
    requestText,
    qaPlan: '/tmp/qa_plan_final.md',
  }
}

function makeRun(prefix) {
  const runDir = mkdtempSync(join(tmpdir(), prefix))
  mkdirSync(join(runDir, 'ledger'), { recursive: true })
  let task = defaultTask(FEATURE, { qaPlan: '/tmp/qa_plan_final.md' }, { runId: RUN_ID })
  task = { ...task, qa_plan: '/tmp/qa_plan_final.md' }
  const save = async (next) => {
    task = next
  }
  return {
    runDir,
    get task() { return task },
    save,
    drive: (current = task) => driveAnalyze({
      runDir,
      runId: RUN_ID,
      parsed: parsedFor('TC81200_1'),
      task: current,
      save,
      checkoutRoot: CHECKOUT,
    }),
  }
}

describe('driveAnalyze', () => {
  let runDir

  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it('returns the task when analyze is already completed', async () => {
    const run = makeRun('qa-wdio-analyze-done-')
    runDir = run.runDir
    const completed = {
      ...run.task,
      stages: {
        ...run.task.stages,
        analyze: { ...run.task.stages.analyze, status: 'completed' },
      },
    }
    const result = await run.drive(completed)
    expect(result).toEqual({ task: completed })
    expect(result.spawn).toBeUndefined()
    expect(existsSync(plannerManifestPath(run.runDir))).toBe(false)
  })

  it('pauses for the planner when the draft is missing', async () => {
    const run = makeRun('qa-wdio-analyze-spawn-')
    runDir = run.runDir
    const result = await run.drive()
    expect(result.spawn.manifestPath).toBe(plannerManifestPath(run.runDir))
    expect(existsSync(result.spawn.manifestPath)).toBe(true)
    expect(result.task.analyze_attempt).toBe(1)
    expect(result.task.stages.analyze.status).toBe('in_progress')
    const prompt = readFileSync(
      plannerPromptSidecarPath(contractDraftPath(run.runDir)),
      'utf8',
    )
    expect(prompt).toContain(CHECKOUT)
    expect(prompt).toContain(sourceInventoryPath(run.runDir))
    expect(prompt).toContain(e2eSuggestionsExtractPath(run.runDir))
    expect(prompt).toContain(automationRequirementsPath(run.runDir))
    expect(prompt).toMatch(/case source/i)
    expect(prompt).toContain('TC81200_1')
    expect(prompt).not.toContain(LIVE_WEB_DOSSIER)
    expect(prompt).not.toMatch(/password\s*[:=]\s*\S+/i)
    expect(existsSync(contractPath(run.runDir))).toBe(false)
  })

  it('includes history and feedback paths on a revision spawn and omits a password value', async () => {
    const run = makeRun('qa-wdio-analyze-revision-')
    runDir = run.runDir
    const revising = {
      ...run.task,
      plan_feedback_round: 1,
      password: 's3-author-secret-xyz',
    }
    const result = await run.drive(revising)
    expect(result.spawn.manifestPath).toBe(plannerManifestPath(run.runDir))
    const prompt = readFileSync(
      plannerPromptSidecarPath(contractDraftPath(run.runDir)),
      'utf8',
    )
    expect(prompt).toContain(automationRequirementsPath(run.runDir))
    expect(prompt).toContain(historyContractPath(run.runDir, 1))
    expect(prompt).toContain(historyPlanPath(run.runDir, 1))
    expect(prompt).toContain(planFeedbackMarkdownPath(run.runDir, 1))
    expect(prompt).not.toContain('s3-author-secret-xyz')
    expect(prompt).not.toMatch(/password\s*[:=]\s*\S+/i)
  })

  it('promotes a valid draft and completes analyze', async () => {
    const run = makeRun('qa-wdio-analyze-promote-')
    runDir = run.runDir
    await writeDraft(run.runDir, loadContractFixture('tc-shape'))
    await writeExtract(run.runDir, loadContractFixture('tc-shape'))
    const result = await run.drive()
    expect(result.spawn).toBeUndefined()
    expect(result.halt).toBeUndefined()
    expect(result.task.stages.analyze.status).toBe('completed')
    expect(await readJson(contractPath(run.runDir))).toMatchObject({
      version: 'wdio-author-contract/v1',
      suite_slug: 'report-sql-view',
    })
    expect(existsSync(contractDraftPath(run.runDir))).toBe(true)
  })

  it('retries once after the first invalid draft', async () => {
    const run = makeRun('qa-wdio-analyze-retry-')
    runDir = run.runDir
    const first = await run.drive()
    expect(first.task.analyze_attempt).toBe(1)
    await writeDraft(run.runDir, loadContractFixture('extra-key'))
    const retry = await run.drive(first.task)
    expect(retry.spawn.manifestPath).toBe(plannerManifestPath(run.runDir))
    expect(retry.task.analyze_attempt).toBe(2)
    expect(retry.halt).toBeUndefined()
    const feedback = await readJson(contractValidationPath(run.runDir))
    expect(feedback.errors).toEqual(['unknown contract keys: notes'])
    expect(feedback.attempt).toBe(1)
    expect(existsSync(contractPath(run.runDir))).toBe(false)
  })

  it('halts analysis-unconfirmed after a second invalid draft', async () => {
    const run = makeRun('qa-wdio-analyze-halt-')
    runDir = run.runDir
    const first = await run.drive()
    await writeDraft(run.runDir, loadContractFixture('extra-key'))
    const retry = await run.drive(first.task)
    const halted = await run.drive(retry.task)
    expect(halted.spawn).toBeUndefined()
    expect(halted.halt).toContain('HALT_REASON: analysis-unconfirmed')
    expect(halted.halt).toContain('unknown contract keys: notes')
    expect(isOperatorAskHalt(halted.halt)).toBe(true)
    expect(halted.task.stages.analyze.status).toBe('halted')
    expect(halted.task.analyze_attempt).toBe(2)
    expect(readFileSync(join(run.runDir, 'halt_analyze.md'), 'utf8')).toContain(
      'analysis-unconfirmed',
    )
    expect(existsSync(contractPath(run.runDir))).toBe(false)
    const feedback = await readJson(contractValidationPath(run.runDir))
    expect(feedback.attempt).toBe(2)
    expect(feedback.errors).toEqual(['unknown contract keys: notes'])
  })

  it('retries then halts analysis-unconfirmed on 1:1 extract disagreement', async () => {
    const run = makeRun('qa-wdio-analyze-mismatch-')
    runDir = run.runDir
    const first = await run.drive()
    expect(first.task.analyze_attempt).toBe(1)
    const fixture = loadContractFixture('tc-shape')
    await writeDraft(run.runDir, fixture)
    await writeExtract(run.runDir, {
      selected_cases: [{ purpose: 'other purpose', objects: ['SQL View report'] }],
    })
    const retry = await run.drive(first.task)
    expect(retry.spawn.manifestPath).toBe(plannerManifestPath(run.runDir))
    expect(retry.task.analyze_attempt).toBe(2)
    await writeDraft(run.runDir, fixture)
    const halted = await run.drive(retry.task)
    expect(halted.spawn).toBeUndefined()
    expect(halted.halt).toContain('HALT_REASON: analysis-unconfirmed')
    expect(halted.halt).toMatch(/purpose does not match extract/)
    expect(isOperatorAskHalt(halted.halt)).toBe(true)
    expect(halted.task.stages.analyze.status).toBe('halted')
    expect(existsSync(contractPath(run.runDir))).toBe(false)
  })
})

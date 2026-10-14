import { afterEach, describe, it, expect, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runFinalReport } from '../../lib/run-reporting/finalReportStage.mjs'
import { buildFinalReportPrompt } from '../../lib/run-reporting/finalReportBuilder.mjs'
import {
  runGithubIssues,
  runReproReport,
  runSuggestionGeneration,
} from '../../lib/run-reporting/postCompletionStages.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { runCandidateTriage } from '../../lib/defect-detection/candidateTriageRun.mjs'
import { persistLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { writeFindingsSummaryArtifact } from '../../lib/run-reporting/findingsSummaryArtifact.mjs'

const FIXED_NOW = '2026-09-28T01:00:00.000Z'
afterEach(() => vi.useRealTimers())

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fr-cost-rewrite-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

function makeState(runDir, { stageStatus = 'in_progress' } = {}) {
  const runId = 'FR-COST'
  const strategyTestRunDir = join(runDir, 'strategy-test')
  mkdirSync(strategyTestRunDir, { recursive: true })
  writeFileSync(join(strategyTestRunDir, 'findings.jsonl'), '', 'utf8')
  const task = defaultTask(runId, join(runDir, 'plan.md'), null, {})
  task.scenarios = [{ id: 'scenario-01', steps_total: 1 }]
  task.stages.final_report.status = stageStatus
  const run = {
    ...defaultRun(runId),
    pw_session_closed_at: '2026-07-28T00:00:00.000Z',
    strategy_test_run_dir: strategyTestRunDir,
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
  return { task, run }
}

function writeSidecar(runDir) {
  writeFileSync(join(runDir, 'final-report.usage.json'), `${JSON.stringify({
    input_tokens: 100,
    output_tokens: 30,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    tokens_source: 'usage.json',
  }, null, 2)}\n`, 'utf8')
}

function writeFinalReportStart(runDir) {
  writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
    kind: 'start', stage: 'final_report', attempt: 1, timestamp: '2026-09-10T12:00:00.000Z',
  })}\n`)
}

function stageRow(report, name) {
  return report.stages.find((stage) => stage.stage === name)
}

function readCostReport(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'cost_report.json'), 'utf8'))
}

function writeStaleCostReport(runDir) {
  writeFileSync(join(runDir, 'cost_report.json'), `${JSON.stringify({
    stages: [{
      stage: 'final_report',
      attempt: 1,
      started_at: '2026-09-10T12:00:00.000Z',
      ended_at: null,
      tokens_source: 'not_reported',
      tokens: { input: 0, output: 0, cache_read: 0, cache_creation: 0 },
    }],
  }, null, 2)}\n`, 'utf8')
}

async function seedPriorSummary(runDir) {
  await runCandidateTriage({ runDir, now: () => FIXED_NOW })
  await persistLiveProgress(runDir, { now: FIXED_NOW })
  await writeFindingsSummaryArtifact(runDir)
}

describe('runFinalReport — cost snapshot rewrite after summarizer', () => {
  it('rewrites cost_report after final_report stage completes', async () => withRunDir(async (runDir) => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    writeSidecar(runDir)
    writeFinalReportStart(runDir)
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    await seedPriorSummary(runDir)

    const returned = await runFinalReport(state, { runDir })

    expect(returned.task.stages.final_report.status).toBe('completed')
    const finalReport = stageRow(readCostReport(runDir), 'final_report')
    expect(finalReport?.ended_at).toEqual(expect.any(String))
    expect(finalReport.ended_at.length).toBeGreaterThan(0)
    expect(finalReport.tokens_source).not.toBe('not_reported')

    const prompt = buildFinalReportPrompt({
      runId: 'FR-COST',
      runDir,
      summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
      scenarioResults: [],
      outputFile: join(runDir, 'final_report.md'),
      strategyTestRunDir: state.run.strategy_test_run_dir,
    })
    expect(prompt).not.toMatch(/Copy the Cost Summary from the already-written snapshot/)
    expect(prompt).not.toMatch(/Copy totals and the per-phase table from the already-written snapshot/)
    expect(prompt).not.toMatch(/blind.?copy|frozen copied/i)
    expect(prompt).toMatch(/pre-summarizer/i)
    expect(prompt).toMatch(/re-aggregate/i)
  }))
})

describe('post-completion stages — cost snapshot rewrite', () => {
  it.each([
    ['suggestion_generation', 'improvement_suggestions.md', runSuggestionGeneration],
    ['repro_report', 'reverification_report.md', runReproReport],
    ['github_issues', 'github_issues_filed.json', runGithubIssues],
  ])('rewrites cost_report when %s output is already on disk', async (_stage, filename, handler) => withRunDir(async (runDir) => {
    const state = makeState(runDir, { stageStatus: 'completed' })
    writeFileSync(join(runDir, filename), '# post-completion output\n')
    writeSidecar(runDir)
    writeFileSync(join(runDir, 'events.jsonl'), [
      JSON.stringify({
        kind: 'start', stage: 'final_report', attempt: 1, timestamp: '2026-09-10T12:00:00.000Z',
      }),
      JSON.stringify({
        kind: 'end', stage: 'final_report', attempt: 1, timestamp: '2026-09-10T12:01:00.000Z',
      }),
    ].join('\n') + '\n')
    writeStaleCostReport(runDir)

    await handler(state, { runDir })

    const finalReport = stageRow(readCostReport(runDir), 'final_report')
    expect(finalReport?.ended_at).toBe('2026-09-10T12:01:00.000Z')
    expect(finalReport.tokens_source).not.toBe('not_reported')
  }))

  it('rewrites cost_report after github_issues stage returns', async () => withRunDir(async (runDir) => {
    const state = makeState(runDir, { stageStatus: 'completed' })
    writeSidecar(runDir)
    writeFileSync(join(runDir, 'events.jsonl'), [
      JSON.stringify({
        kind: 'start', stage: 'final_report', attempt: 1, timestamp: '2026-09-10T12:00:00.000Z',
      }),
      JSON.stringify({
        kind: 'end', stage: 'final_report', attempt: 1, timestamp: '2026-09-10T12:01:00.000Z',
      }),
    ].join('\n') + '\n')
    writeStaleCostReport(runDir)

    await runGithubIssues(state, { runDir })

    const finalReport = stageRow(readCostReport(runDir), 'final_report')
    expect(finalReport?.ended_at).toBe('2026-09-10T12:01:00.000Z')
    expect(finalReport.tokens_source).not.toBe('not_reported')
  }))
})

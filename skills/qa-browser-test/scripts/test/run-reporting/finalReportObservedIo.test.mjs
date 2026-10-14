// The run-level reporting artifacts, recorded when the resume finds them.
//
// `final_report.md` is summarizer-written. `cost_report.json`/`.md` and
// `run_usage.json` are Node snapshots published before dispatch and again on
// resume. They are observed with `declared: false` so the ledger knows them
// without the gate promising the summarizer-written report.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runFinalReport } from '../../lib/run-reporting/finalReportStage.mjs'
import { runCandidateTriage } from '../../lib/defect-detection/candidateTriageRun.mjs'
import { persistLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { writeFindingsSummaryArtifact } from '../../lib/run-reporting/findingsSummaryArtifact.mjs'

let runDir
const FIXED_NOW = '2026-09-28T01:00:00.000Z'

const ioRows = () => {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((record) => record.kind === 'io')
}

// The resume shape: the stage is in_progress and final_report.md is on disk, which
// is the branch that finishes the stage rather than dispatching again.
const resumeState = () => ({
  task: {
    run_id: 'RUN-1',
    stages: { final_report: { status: 'in_progress' } },
    scenarios: [],
  },
  run: { run_id: 'RUN-1', strategy_test_run_dir: join(runDir, 'strategy-test') },
})

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(FIXED_NOW)
  runDir = mkdtempSync(join(tmpdir(), 'qbt-final-observed-'))
  mkdirSync(join(runDir, 'strategy-test'), { recursive: true })
  // Written by the summarizer subagent, which is why node never declared them.
  writeFileSync(join(runDir, 'final_report.md'), '# QA Run Report\n', 'utf8')
  writeFileSync(join(runDir, 'cost_report.json'), '{"total":{}}', 'utf8')
  writeFileSync(join(runDir, 'cost_report.md'), '| stage |\n', 'utf8')
  await runCandidateTriage({ runDir, now: () => FIXED_NOW })
  await persistLiveProgress(runDir, { now: FIXED_NOW })
  await writeFindingsSummaryArtifact(runDir)
})
afterEach(() => {
  vi.useRealTimers()
  rmSync(runDir, { recursive: true, force: true })
})

describe('runFinalReport — the report artifacts as observed output', () => {
  it('records the cost report and run usage Node published', async () => {
    await runFinalReport(resumeState(), { runDir, stage: 'final_report' })

    const observed = ioRows().filter((row) => row.declared === false).map((row) => row.path)
    expect(observed).toEqual(expect.arrayContaining([
      join(runDir, 'cost_report.json'),
      join(runDir, 'cost_report.md'),
      join(runDir, 'run_usage.json'),
      join(runDir, 'defect_candidates_triage.json'),
    ]))
  })

  it('records them as observations, so the gate gains no new promise', async () => {
    await runFinalReport(resumeState(), { runDir, stage: 'final_report' })
    const costRow = ioRows().find((row) => row.path === join(runDir, 'cost_report.json'))
    expect(costRow.declared).toBe(false)
    expect(costRow.present).toBe(true)
    expect(costRow.stage).toBe('final_report')
  })

  it('publishes a Node cost snapshot before observing it on resume', async () => {
    rmSync(join(runDir, 'cost_report.json'))
    await runFinalReport(resumeState(), { runDir, stage: 'final_report' })

    const costRow = ioRows().find((row) => row.path === join(runDir, 'cost_report.json'))
    expect(existsSync(join(runDir, 'cost_report.json'))).toBe(true)
    expect(costRow.present).toBe(true)
  })
})

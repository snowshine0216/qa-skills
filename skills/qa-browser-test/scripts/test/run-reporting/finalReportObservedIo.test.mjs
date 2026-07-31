// The run-level reporting artifacts, recorded when the resume finds them.
//
// `final_report.md` is the one file this stage declares, and it was the only one
// recorded. The three beside it — the cost report in both formats, and the derived
// run usage — are written by the SUMMARIZER SUBAGENT after node has exited, so no
// declaration could ever have covered them: at the moment the stage declares its
// outputs they do not exist, and a declared-and-absent output is a violation.
//
// The resumed process is the first point they are facts. That is where they are
// observed, with `declared: false`, so the ledger knows them without the gate
// promising them.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runFinalReport } from '../../lib/run-reporting/finalReportStage.mjs'

let runDir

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

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'qbt-final-observed-'))
  mkdirSync(join(runDir, 'strategy-test'), { recursive: true })
  // Written by the summarizer subagent, which is why node never declared them.
  writeFileSync(join(runDir, 'final_report.md'), '# QA Run Report\n', 'utf8')
  writeFileSync(join(runDir, 'cost_report.json'), '{"total":{}}', 'utf8')
  writeFileSync(join(runDir, 'cost_report.md'), '| stage |\n', 'utf8')
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('runFinalReport — the report artifacts as observed output', () => {
  it('records the cost report and run usage the subagent produced', async () => {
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

  // A run whose summarizer wrote no cost report still gets a row saying so — "we
  // looked and it was not there" is a fact about the run, and it is exactly the
  // fact a silent omission hides.
  it('records an absent cost report as present:false', async () => {
    rmSync(join(runDir, 'cost_report.json'))
    await runFinalReport(resumeState(), { runDir, stage: 'final_report' })

    const costRow = ioRows().find((row) => row.path === join(runDir, 'cost_report.json'))
    expect(costRow.present).toBe(false)
    expect(costRow.bytes).toBeNull()
  })
})

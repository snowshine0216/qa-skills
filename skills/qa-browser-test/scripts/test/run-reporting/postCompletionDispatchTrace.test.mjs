// The two post-completion stages that dispatch a subagent must record it.
//
// They are the pipeline's only spawning stages that do NOT throw the spawn signal:
// they print `SPAWN_MANIFEST:` themselves and return state normally. stageTrace's
// paused branch — where every other stage's dispatch is recorded — therefore never
// runs for them, so without this they would spawn an agent, write its prompt
// nowhere, and leave the trace claiming the stage closed having called nothing.
//
// The driver is exercised for real. A test that called recordManifestDispatch
// itself would prove the recorder works and say nothing about whether anything
// calls it — which is exactly the gap this test exists to close.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runReproReport } from '../../lib/run-reporting/postCompletionStages.mjs'
import { makeRunDirFixture } from '../helpers/reproFixture.mjs'

let base
let runDir

const llmRows = () => {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((record) => record.kind === 'llm')
}

// The same fixture the reproReportBuilder suite uses, rather than a hand-rolled
// one: this test cares about the DISPATCH the driver records, so the run dir has to
// be shaped well enough for the real builder to reach the point of writing a
// manifest — task.json, the environment, the report, and a failing scenario.
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'qbt-postcompletion-'))
  runDir = makeRunDirFixture(base, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
})
afterEach(() => rmSync(base, { recursive: true, force: true }))

describe('runReproReport — the dispatch it makes is recorded', () => {
  it('writes an llm dispatch row naming the agent and the manifest', async () => {
    await runReproReport({ run: { run_id: 'BCIN-8099' } }, { runDir, stage: 'repro_report' })

    const rows = llmRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ stage: 'repro_report', lifecycle: 'dispatched' })
    expect(rows[0].manifest_path).toMatch(/spawn_manifest/)
    expect(rows[0].agent_name).toMatch(/\S/)
  })

  it('writes the re-verification writer\'s prompt to a readable sidecar', async () => {
    await runReproReport({ run: { run_id: 'BCIN-8099' } }, { runDir, stage: 'repro_report' })

    const [row] = llmRows()
    expect(existsSync(row.prompt_path)).toBe(true)
    expect(readFileSync(row.prompt_path, 'utf8').length).toBeGreaterThan(0)
  })

  // The record must stay `dispatched`. The subagent has not run — this process is
  // about to exit — so a completion here would be a claim about an artifact nobody
  // has looked for.
  it('leaves the call dispatched rather than guessing at its outcome', async () => {
    await runReproReport({ run: { run_id: 'BCIN-8099' } }, { runDir, stage: 'repro_report' })
    expect(llmRows()[0].lifecycle).toBe('dispatched')
  })

  // A run with nothing to re-verify writes no manifest and dispatches nothing, so
  // there is no call to record either.
  it('records nothing when there is no manifest to dispatch', async () => {
    const clean = makeRunDirFixture(base, { runId: 'BCIN-0000', scenarios: [{ id: 'scenario-01', status: 'pass' }] })
    runDir = clean

    await runReproReport({ run: { run_id: 'BCIN-0000' } }, { runDir, stage: 'repro_report' })
    expect(llmRows()).toHaveLength(0)
  })
})

// The two post-completion stages that dispatch a subagent must record it — and
// since they were converted to throw the spawn signal, the CHOKE POINT records it.
//
// They used to be the pipeline's only spawning stages that did not throw: they
// printed `SPAWN_MANIFEST:` themselves, returned state normally, and so had to
// hand-roll their own llm dispatch record because stageTrace's paused branch never
// ran for them. That hand-rolled copy is gone; these tests exist to prove the
// generic path really covers them, which is the whole point of the conversion.
//
// THE DRIVER IS EXERCISED THROUGH `runStageTraced`, not called directly. Calling
// the handler alone would now only observe a thrown signal and say nothing about
// whether anything downstream turns it into a record — which is exactly the gap
// this file exists to close, in the opposite direction from before.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runReproReport } from '../../lib/run-reporting/postCompletionStages.mjs'
import { runStageTraced } from '../../lib/trace/stageTrace.mjs'
import { loadState } from '../../lib/run-context/workflowState.mjs'
import { isSpawnSignal } from '../../lib/pipeline/spawnSignal.mjs'
import { makeRunDirFixture } from '../helpers/reproFixture.mjs'

let base
let runDir

const traceRows = (kind) => {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').split('\n').filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((record) => record.kind === kind)
}
const llmRows = () => traceRows('llm')

// The real loaded state, not a hand-built stub: the handler now calls saveState
// before it throws, and saveState needs the taskPath/runPath pair that only
// loadState produces. A stub would pass a test the production path cannot.
const load = () => loadState(runDir, { run_id: 'BCIN-8099' })

const dispatch = async () => runStageTraced({
  handler: runReproReport,
  state: await load(),
  stageOpts: { runDir, stage: 'repro_report' },
  opts: { runDir, stage: 'repro_report' },
})

// The same fixture the reproReportBuilder suite uses, rather than a hand-rolled
// one: this test cares about the DISPATCH the driver records, so the run dir has to
// be shaped well enough for the real builder to reach the point of writing a
// manifest — task.json, the environment, the report, and a failing scenario.
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'qbt-postcompletion-'))
  runDir = makeRunDirFixture(base, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
})
afterEach(() => rmSync(base, { recursive: true, force: true }))

describe('runReproReport — the dispatch it makes is recorded by the choke point', () => {
  it('writes an llm dispatch row naming the agent and the manifest', async () => {
    await dispatch()

    const rows = llmRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ stage: 'repro_report', lifecycle: 'dispatched' })
    expect(rows[0].manifest_path).toMatch(/spawn_manifest/)
    expect(rows[0].agent_name).toMatch(/\S/)
  })

  it('writes the re-verification writer\'s prompt to a readable sidecar', async () => {
    await dispatch()

    const [row] = llmRows()
    expect(existsSync(row.prompt_path)).toBe(true)
    expect(readFileSync(row.prompt_path, 'utf8').length).toBeGreaterThan(0)
  })

  // The record must stay `dispatched`. The subagent has not run — this process is
  // about to exit — so a completion here would be a claim about an artifact nobody
  // has looked for. The PAUSED branch does not sweep, which is what preserves it.
  it('leaves the call dispatched rather than guessing at its outcome', async () => {
    await dispatch()
    expect(llmRows()[0].lifecycle).toBe('dispatched')
  })

  // The signal itself, at the handler. Asserted separately from the record above so
  // a future change that stops throwing cannot keep this file green by accident.
  it('throws the spawn signal carrying the manifest path', async () => {
    const state = await load()
    await expect(runReproReport(state, { runDir, stage: 'repro_report' })).rejects.toSatisfy(
      (err) => isSpawnSignal(err) && /spawn_manifest/.test(err.manifestPath),
    )
  })

  // What the conversion actually changes in the trace, said out loud: the stage
  // records a `spawn_pause` step and NO close, because nothing resumes a
  // post-completion stage. Measured to cost nothing — the stage rollup takes its
  // attempts from the cost channel (events.jsonl) and these stages bracket no
  // lifecycle events, so the reserved row reads `not_run` either way.
  it('records a spawn_pause step and leaves the stage open', async () => {
    await dispatch()

    expect(traceRows('step').map((row) => row.name)).toContain('spawn_pause')
    const lifecycles = traceRows('stage').map((row) => row.lifecycle)
    expect(lifecycles).toContain('open')
    expect(lifecycles).not.toContain('close')
  })

  // A run with nothing to re-verify writes no manifest and dispatches nothing, so
  // there is no call to record either — and it must NOT throw, or the orchestrator
  // would be handed `SPAWN_MANIFEST: null` to dispatch. This is the branch that
  // keeps the post-completion sweep exclusion load-bearing: it closes normally.
  it('returns normally and records nothing when there is no manifest to dispatch', async () => {
    runDir = makeRunDirFixture(base, { runId: 'BCIN-0000', scenarios: [{ id: 'scenario-01', status: 'pass' }] })

    const result = await runStageTraced({
      handler: runReproReport,
      state: await loadState(runDir, { run_id: 'BCIN-0000' }),
      stageOpts: { runDir, stage: 'repro_report' },
      opts: { runDir, stage: 'repro_report' },
    })

    expect(result.outcome).toBe('closed')
    expect(llmRows()).toHaveLength(0)
  })
})

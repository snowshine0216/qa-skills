// The ORDER of runFinalReport's guards is load-bearing, and before this file it was
// described only by the code's own layout. Each case here fails if the corresponding
// guard is hoisted above or sunk below its neighbour, so the decomposition into
// finalReportScenarios / finalReportCoverage / finalReportSnapshots /
// finalReportPromptInput / finalReportDispatch cannot silently reorder them.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runFinalReport } from '../../lib/run-reporting/finalReportStage.mjs'
import { isSpawnSignal } from '../../lib/pipeline/spawnSignal.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fr-ordering-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

// `pw_session_closed_at` is pre-set on every state here so closeOnceIfNeeded short-circuits
// instead of shelling out to `playwright-cli close` from a unit test.
function makeState(runDir, { stageStatus = 'pending', strategyTestRunDir = '/runs/strategy/test-1' } = {}) {
  const runId = 'FR-ORD'
  const task = defaultTask(runId, join(runDir, 'plan.md'), null, {})
  task.scenarios = [{ id: 'scenario-01', steps_total: 1 }]
  task.stages.final_report.status = stageStatus
  const run = {
    ...defaultRun(runId),
    pw_session_closed_at: '2026-07-28T00:00:00.000Z',
    ...(strategyTestRunDir ? { strategy_test_run_dir: strategyTestRunDir } : {}),
  }
  const taskPath = join(runDir, 'task.json')
  const runPath = join(runDir, 'run.json')
  writeFileSync(taskPath, JSON.stringify(task))
  writeFileSync(runPath, JSON.stringify(run))
  return { taskPath, runPath, task, run }
}

function writeSpawnEvents(runDir, count, stage = 'final_report') {
  const lines = Array.from({ length: count }, (_, i) =>
    JSON.stringify({ kind: 'spawn', stage, attempt: i + 1, subagent: 'qa-run-summarizer' }))
  writeFileSync(join(runDir, 'events.jsonl'), `${lines.join('\n')}\n`)
}

async function capture(state, opts) {
  try { return { returned: await runFinalReport(state, opts), error: null } } catch (error) { return { returned: null, error } }
}

const MANIFEST = 'spawn_manifest_final_report.json'

describe('runFinalReport — guard ordering', () => {
  it('the completed short-circuit runs BEFORE the run-usage aggregation', () => withRunDir(async (runDir) => {
    const state = makeState(runDir, { stageStatus: 'completed' })
    const { error } = await capture(state, { runDir })
    expect(error).toBeNull()
    // Hoisting maybeWriteDerivedRunUsage above the short-circuit would rewrite this file
    // on every post-completion CLI invocation.
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(false)
    expect(existsSync(join(runDir, MANIFEST))).toBe(false)
  }))

  it('the run-usage aggregation runs BEFORE the resume short-circuit', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    const { error } = await capture(state, { runDir })
    expect(error).toBeNull()
    // Sinking it below the resume branch would leave a resumed run with no derived usage.
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(true)
  }))

  it('the resume short-circuit runs BEFORE the retry-cap guard', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    writeSpawnEvents(runDir, MAX_SPAWN_ATTEMPTS)
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    const { returned, error } = await capture(state, { runDir })
    // A run that burned every attempt but DID produce the report must complete, not throw.
    expect(error).toBeNull()
    expect(returned.task.stages.final_report.status).toBe('completed')
  }))

  it('the retry-cap guard runs BEFORE any manifest is written', () => withRunDir(async (runDir) => {
    writeSpawnEvents(runDir, MAX_SPAWN_ATTEMPTS)
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    const { error } = await capture(state, { runDir })
    expect(error?.message).toMatch(/final_report stage failed after 3 spawn attempts/)
    expect(isSpawnSignal(error)).toBe(false)
    expect(existsSync(join(runDir, MANIFEST))).toBe(false)
  }))

  it('the strategy_test_run_dir guard runs BEFORE any manifest is written', () => withRunDir(async (runDir) => {
    const state = makeState(runDir, { strategyTestRunDir: null })
    const { error } = await capture(state, { runDir })
    expect(error?.message).toMatch(/run\.strategy_test_run_dir is missing/)
    expect(existsSync(join(runDir, MANIFEST))).toBe(false)
  }))

  it('spawn attempts recorded against OTHER stages never consume final_report budget', () => withRunDir(async (runDir) => {
    writeSpawnEvents(runDir, MAX_SPAWN_ATTEMPTS, 'execution')
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    const { error } = await capture(state, { runDir })
    expect(isSpawnSignal(error)).toBe(true)
  }))

  it('dispatches with the NEXT attempt number, continuing the recorded spawn count', () => withRunDir(async (runDir) => {
    writeSpawnEvents(runDir, 1)
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    const { error } = await capture(state, { runDir })
    expect(isSpawnSignal(error)).toBe(true)
    const attempts = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .split('\n').filter(Boolean).map(l => JSON.parse(l))
      .filter(e => e.kind === 'spawn' && e.stage === 'final_report')
      .map(e => e.attempt)
    expect(attempts).toEqual([1, 2])
  }))
})

// The ORDER of runFinalReport's guards is load-bearing, and before this file it was
// described only by the code's own layout. Each case here fails if the corresponding
// guard is hoisted above or sunk below its neighbour, so the decomposition into
// finalReportScenarios / finalReportCoverage / finalReportSnapshots /
// finalReportPromptInput / finalReportDispatch cannot silently reorder them.
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runFinalReport } from '../../lib/run-reporting/finalReportStage.mjs'
import { isSpawnSignal } from '../../lib/pipeline/spawnSignal.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { runCandidateTriage } from '../../lib/defect-detection/candidateTriageRun.mjs'
import { persistLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { writeFindingsSummaryArtifact } from '../../lib/run-reporting/findingsSummaryArtifact.mjs'

const FIXED_NOW = '2026-09-28T01:00:00.000Z'
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(FIXED_NOW) })
afterEach(() => vi.useRealTimers())

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fr-ordering-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

// `pw_session_closed_at` is pre-set on every state here so closeOnceIfNeeded short-circuits
// instead of shelling out to `playwright-cli close` from a unit test.
function makeState(runDir, { stageStatus = 'pending', strategyTestRunDir = undefined } = {}) {
  const runId = 'FR-ORD'
  const effectiveStrategyDir = strategyTestRunDir === undefined ? join(runDir, 'strategy-test') : strategyTestRunDir
  if (effectiveStrategyDir) {
    mkdirSync(effectiveStrategyDir, { recursive: true })
    writeFileSync(join(effectiveStrategyDir, 'findings.jsonl'), '', 'utf8')
  }
  const task = defaultTask(runId, join(runDir, 'plan.md'), null, {})
  task.scenarios = [{ id: 'scenario-01', steps_total: 1 }]
  task.stages.final_report.status = stageStatus
  const run = {
    ...defaultRun(runId),
    pw_session_closed_at: '2026-07-28T00:00:00.000Z',
    ...(effectiveStrategyDir ? { strategy_test_run_dir: effectiveStrategyDir } : {}),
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

async function seedPriorSummary(runDir) {
  await runCandidateTriage({ runDir, now: () => FIXED_NOW })
  await persistLiveProgress(runDir, { now: FIXED_NOW })
  await writeFindingsSummaryArtifact(runDir)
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
    expect(existsSync(join(runDir, 'cost_report.json'))).toBe(false)
    expect(existsSync(join(runDir, MANIFEST))).toBe(false)
  }))

  it('the run-usage aggregation runs BEFORE the resume short-circuit', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    await seedPriorSummary(runDir)
    const { error } = await capture(state, { runDir })
    expect(error).toBeNull()
    // Sinking it below the resume branch would leave a resumed run with no derived usage.
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(true)
    expect(existsSync(join(runDir, 'cost_report.json'))).toBe(true)
  }))

  // S5.3: the campaign rollup is written from the resume branch's IN-MEMORY completed state
  // (XS-1) — the dispatcher persists task.json only after the handler returns, so a rollup
  // that re-read disk would show this run as in_progress forever (the completed
  // short-circuit never re-enters the branch). Pinned at the stage level, not just the seam.
  it('the resume completion writes the campaign rollup at the feature root with the completed in-memory state', () => withRunDir(async (tmp) => {
    const featureRoot = join(tmp, 'FR-ORD')
    const runDir = join(featureRoot, 'runs', '20260917T060000Z-ffffffff')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    await seedPriorSummary(runDir)
    const { returned, error } = await capture(state, { runDir })
    expect(error).toBeNull()
    expect(returned.task.stages.final_report.status).toBe('completed')
    const model = JSON.parse(readFileSync(join(featureRoot, 'campaign_report.json'), 'utf8'))
    expect(model.runs).toEqual([expect.objectContaining({ run_id: '20260917T060000Z-ffffffff', task_status: 'completed' })])
    expect(model.runs[0].finalized_at).toEqual(expect.any(String))
    // Still in_progress on disk: the seam did not persist, the dispatcher will.
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).stages.final_report.status).toBe('in_progress')
    expect(existsSync(join(featureRoot, 'campaign_report.md'))).toBe(true)
  }))

  it('the completed short-circuit never writes the campaign rollup', () => withRunDir(async (tmp) => {
    const featureRoot = join(tmp, 'FR-ORD')
    const runDir = join(featureRoot, 'runs', '20260917T060000Z-ffffffff')
    mkdirSync(runDir, { recursive: true })
    const state = makeState(runDir, { stageStatus: 'completed' })
    const { error } = await capture(state, { runDir })
    expect(error).toBeNull()
    expect(existsSync(join(featureRoot, 'campaign_report.json'))).toBe(false)
  }))

  it('requires an exact prior findings summary before a resumed report can complete', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    await seedPriorSummary(runDir)

    const { returned, error } = await capture(state, { runDir })

    expect(error).toBeNull()
    expect(returned.task.stages.final_report.status).toBe('completed')
    expect(JSON.parse(readFileSync(join(runDir, 'findings_summary.json'), 'utf8')))
      .toMatchObject({ reconciliation_status: 'reconciled' })
  }))

  it('rejects a forged v3 manifest on the resume path before completing the report', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 3,
      campaigns: [{ id: 'campaign-a' }],
      execution_units: [],
      checks: [],
      content_hash: 'forged',
    }))

    const { returned, error } = await capture(state, { runDir })

    expect(returned).toBeNull()
    expect(error?.code).toBe('V3_MANIFEST_INTEGRITY_MISMATCH')
    expect(state.task.stages.final_report.status).toBe('in_progress')
  }))

  it.each([
    ['downgraded', { coverage_contract_version: 2 }],
    ['missing', null],
  ])('rejects a %s coverage manifest when task state proves this is a v3 run', (_label, manifest) => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    state.task.scenarios[0].v3 = { campaign_id: 'campaign-a', role: 'master' }
    if (manifest) writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))

    const { returned, error } = await capture(state, { runDir })

    expect(returned).toBeNull()
    expect(error?.code).toBe('V3_MANIFEST_INTEGRITY_MISMATCH')
    expect(state.task.stages.final_report.status).toBe('in_progress')
  }))

  it('does not complete a resumed report without the required strategy-test run', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    const state = makeState(runDir, { stageStatus: 'in_progress', strategyTestRunDir: null })

    const { returned, error } = await capture(state, { runDir })

    expect(returned).toBeNull()
    expect(error?.message).toMatch(/run\.strategy_test_run_dir is missing/)
    expect(state.task.stages.final_report.status).toBe('in_progress')
  }))

  it('does not finalize a resumed report when regenerated findings do not reconcile', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'findings.jsonl'), `${JSON.stringify({ finding_id: 'unit-only' })}\n`)
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'meta.json'), JSON.stringify({ scenario_id: 'scenario-01', findings_captured: 1 }))

    const { returned, error } = await capture(state, { runDir })

    expect(returned).toBeNull()
    expect(error?.code).toBe('FINDINGS_RECONCILIATION_FAILED')
    expect(state.task.stages.final_report.status).toBe('in_progress')
  }))

  // C3's detection chain (dedupeSignals / applyAllowlist / classifyIntermittency) had no
  // caller on the run path at all — its only production importer was a benchmark. Stage 8
  // is where the C3 block promises the executor that triage happens, so this is where it
  // is called, and it must sit in the same band as the usage aggregation: after the
  // completed short-circuit, before the resume one.
  it('C3 candidate triage filters the lifetime allowlist, preserves raw bytes, and writes only survivors', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), JSON.stringify({
      scenario_id: 'scenario-01',
      status: 'pass',
      defect_candidates: [
        {
          channel: 'network', level: 'error', status: 404, ts: 5,
          url: 'https://env/static/mstr-vi-react-105.js', message: 'Not Found',
        },
        {
          channel: 'network', level: 'error', status: 404, ts: 6,
          url: 'https://docs.google.com/spreadsheets/d/1', message: 'Not Found',
        },
      ],
    }))
    const rawResult = readFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), 'utf8')
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    await seedPriorSummary(runDir)
    const { error } = await capture(state, { runDir })
    expect(error).toBeNull()
    const store = readFileSync(join(runDir, 'product_defects.jsonl'), 'utf8').trim().split('\n')
    expect(store.length).toBe(1)
    expect(JSON.parse(store[0]).source).toBe('network')
    expect(JSON.parse(store[0]).evidence.url).toContain('docs.google.com/spreadsheets')
    const triage = JSON.parse(readFileSync(join(runDir, 'defect_candidates_triage.json'), 'utf8'))
    expect(triage.counts.surviving_product_defect_candidates).toBe(1)
    expect(triage.counts.allowlisted_candidates).toBe(1)
    expect(readFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), 'utf8')).toBe(rawResult)
  }))

  it('C3 candidate triage runs AFTER the completed short-circuit', () => withRunDir(async (runDir) => {
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), JSON.stringify({
      defect_candidates: [{ channel: 'console', level: 'error', url: '', status: null, message: 'TypeError: x', ts: 1 }],
    }))
    const state = makeState(runDir, { stageStatus: 'completed' })
    const { error } = await capture(state, { runDir })
    expect(error).toBeNull()
    // A post-completion CLI invocation must not rewrite a run's defect store.
    expect(existsSync(join(runDir, 'product_defects.jsonl'))).toBe(false)
  }))

  it('persists candidate triage before dispatching the final reporter that consumes it', () => withRunDir(async (runDir) => {
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), JSON.stringify({
      scenario_id: 'scenario-01',
      status: 'pass',
      defect_candidates: [{
        source: 'console', channel: 'console', level: 'error',
        url: '', status: null, message: 'TypeError: x', ts: 1,
      }],
    }))
    const state = makeState(runDir)
    const { error } = await capture(state, { runDir })
    expect(isSpawnSignal(error)).toBe(true)
    expect(existsSync(join(runDir, 'defect_candidates_triage.json'))).toBe(true)
    const manifest = JSON.parse(readFileSync(join(runDir, MANIFEST), 'utf8'))
    expect(manifest.requests[0].dispatch.args.task).toContain(
      join(runDir, 'defect_candidates_triage.json'),
    )
  }))

  it('the resume short-circuit runs BEFORE the retry-cap guard', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'final_report.md'), '# report\n')
    writeSpawnEvents(runDir, MAX_SPAWN_ATTEMPTS)
    const state = makeState(runDir, { stageStatus: 'in_progress' })
    await seedPriorSummary(runDir)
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

  it('rejects a forged v3 manifest before tallying or dispatching the final reporter', () => withRunDir(async (runDir) => {
    const state = makeState(runDir)
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 3,
      campaigns: [{ id: 'campaign-a' }],
      execution_units: [],
      checks: [],
      content_hash: 'forged',
    }))

    const { error } = await capture(state, { runDir })

    expect(error?.code).toBe('V3_MANIFEST_INTEGRITY_MISMATCH')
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

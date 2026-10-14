import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs'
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

const roots = []
const FIXED_NOW = '2026-09-28T01:00:00.000Z'

function writeJson(path, value) {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value)}\n`)
}

function confirmedFinding(runId) {
  return {
    schema_version: 'qbt-behavioral-finding/v1', fingerprint: 'a'.repeat(64),
    source: 'assertion', oracle: { description: 'Saved selector stays targeted', source_ref: 'spec.md#save' },
    expected_behavior: 'Selector remains targeted', observed_behavior: 'Selector targets every element',
    reproduction_steps: ['Open dashboard', 'Save dossier'],
    scope: { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: [] },
    claimed_scope: { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: [] },
    confirmation: 'confirmed', confirmation_evidence: {
      authored_by: 'parent', source_ref: 'repro.md#confirmed', evidence_refs: ['evidence/confirmed.json'],
      reproduced: true, source_sha256: 'b'.repeat(64),
    },
    occurrences: 1, sources: [{
      candidate_source: 'assertion', result_path: 'scenarios/scenario-01/result.json',
      evidence_refs: ['evidence/confirmed.json'], source_authority_state: 'valid',
      execution: { run_id: runId, unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
        source_fingerprint: 'c'.repeat(64) },
    }],
    first_detected_at: FIXED_NOW, last_detected_at: FIXED_NOW,
  }
}

function makeRun() {
  const runDir = mkdtempSync(join(tmpdir(), 'final-report-resume-authority-'))
  roots.push(runDir)
  const runId = 'FR-RESUME-AUTHORITY'
  const strategyTestRunDir = join(runDir, 'strategy-test')
  mkdirSync(strategyTestRunDir, { recursive: true })
  writeFileSync(join(strategyTestRunDir, 'findings.jsonl'), '')
  const task = defaultTask(runId, join(runDir, 'plan.md'), null, {})
  task.scenarios = []
  task.stages.final_report.status = 'in_progress'
  const run = { ...defaultRun(runId), strategy_test_run_dir: strategyTestRunDir,
    pw_session_closed_at: FIXED_NOW }
  const taskPath = join(runDir, 'task.json')
  const runPath = join(runDir, 'run.json')
  writeJson(taskPath, task)
  writeJson(runPath, run)
  return { runDir, state: { taskPath, runPath, task, run } }
}

async function capture(state, runDir) {
  try { return { returned: await runFinalReport(state, { runDir }), error: null } }
  catch (error) { return { returned: null, error } }
}

async function seedPriorSummary(runDir) {
  await runCandidateTriage({ runDir, now: () => FIXED_NOW })
  await persistLiveProgress(runDir, { now: FIXED_NOW })
  await writeFindingsSummaryArtifact(runDir)
}

afterEach(() => {
  vi.useRealTimers()
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

describe('runFinalReport — resumed report authority', () => {
  it('rejects resumed confirmed prose when Stage 8 fails and prior summary is missing', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
    const { runDir, state } = makeRun()
    const reportPath = join(runDir, 'final_report.md')
    writeFileSync(reportPath, '# Confirmed behavioral defect\n')
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'), `${JSON.stringify(confirmedFinding(state.run.run_id))}\n`)
    writeFileSync(join(runDir, 'events.jsonl'), '{malformed-final-line')

    const { returned, error } = await capture(state, runDir)

    expect(returned).toBeNull()
    expect(error?.code).toBe('FINAL_REPORT_INPUT_STALE')
    expect(existsSync(reportPath)).toBe(false)
    expect(state.task.stages.final_report.status).toBe('in_progress')
    const triage = JSON.parse(readFileSync(join(runDir, 'defect_candidates_triage.json'), 'utf8'))
    expect(triage.behavioral_triage.status).toBe('failed')
    const summary = JSON.parse(readFileSync(join(runDir, 'findings_summary.json'), 'utf8'))
    expect(summary.behavioral_findings).toMatchObject({ availability: 'partial', counts: null })
  })

  it('dispatches a fresh summarizer after the malformed journal is repaired under cap', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
    const { runDir, state } = makeRun()
    const reportPath = join(runDir, 'final_report.md')
    writeFileSync(reportPath, '# Confirmed behavioral defect\n')
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'), `${JSON.stringify(confirmedFinding(state.run.run_id))}\n`)
    writeFileSync(join(runDir, 'events.jsonl'), '{malformed-final-line')
    expect((await capture(state, runDir)).error?.code).toBe('FINAL_REPORT_INPUT_STALE')

    writeFileSync(join(runDir, 'events.jsonl'), '')
    const { error } = await capture(state, runDir)

    expect(isSpawnSignal(error)).toBe(true)
    expect(existsSync(join(runDir, 'spawn_manifest_final_report.json'))).toBe(true)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.filter((event) => event.kind === 'spawn')).toEqual([
      expect.objectContaining({ stage: 'final_report', attempt: 1 }),
    ])
  })

  it('returns the terminal spawn-cap error after stale report invalidation', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
    const { runDir, state } = makeRun()
    const reportPath = join(runDir, 'final_report.md')
    writeFileSync(reportPath, '# Confirmed behavioral defect\n')
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'), `${JSON.stringify(confirmedFinding(state.run.run_id))}\n`)
    writeFileSync(join(runDir, 'events.jsonl'), '{malformed-final-line')
    expect((await capture(state, runDir)).error?.code).toBe('FINAL_REPORT_INPUT_STALE')

    const spawns = Array.from({ length: MAX_SPAWN_ATTEMPTS }, (_, index) => JSON.stringify({
      kind: 'spawn', stage: 'final_report', subagent: 'qa-run-summarizer', attempt: index + 1,
    }))
    writeFileSync(join(runDir, 'events.jsonl'), `${spawns.join('\n')}\n`)
    const { error } = await capture(state, runDir)

    expect(error?.message).toMatch(/final_report stage failed after 3 spawn attempts/)
    expect(isSpawnSignal(error)).toBe(false)
    expect(existsSync(join(runDir, 'spawn_manifest_final_report.json'))).toBe(false)
    expect(state.task.stages.final_report.status).toBe('in_progress')
  })

  it('invalidates a legacy no-data report when its prior summary is missing', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
    const { runDir, state } = makeRun()
    const reportPath = join(runDir, 'final_report.md')
    writeFileSync(reportPath, '# Legacy report without typed summary\n')

    const { error } = await capture(state, runDir)

    expect(error?.code).toBe('FINAL_REPORT_INPUT_STALE')
    expect(existsSync(reportPath)).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'findings_summary.json'), 'utf8')))
      .toMatchObject({ reconciliation_status: 'reconciled' })
  })

  it('permits resumed completion when prior and current summaries match exactly', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
    const { runDir, state } = makeRun()
    await seedPriorSummary(runDir)
    const prior = readFileSync(join(runDir, 'findings_summary.json'), 'utf8')
    writeFileSync(join(runDir, 'final_report.md'), '# Report with typed proof\n')

    const { returned, error } = await capture(state, runDir)

    expect(error).toBeNull()
    expect(returned.task.stages.final_report.status).toBe('completed')
    expect(readFileSync(join(runDir, 'findings_summary.json'), 'utf8')).toBe(prior)
  })

  it('removes unproven Markdown before propagating an unreconciled summary error', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(FIXED_NOW)
    const { runDir, state } = makeRun()
    const reportPath = join(runDir, 'final_report.md')
    writeFileSync(reportPath, '# Unproven report\n')
    writeJson(join(runDir, 'scenarios', 'scenario-01', 'meta.json'), {
      scenario_id: 'scenario-01', findings_captured: 1,
    })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'findings.jsonl'),
      `${JSON.stringify({ finding_id: 'unit-only' })}\n`)

    const { error } = await capture(state, runDir)

    expect(error?.code).toBe('FINDINGS_RECONCILIATION_FAILED')
    expect(existsSync(reportPath)).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'findings_summary.json'), 'utf8')))
      .toMatchObject({ reconciliation_status: 'over_attributed' })
    expect(state.task.stages.final_report.status).toBe('in_progress')
  })
})

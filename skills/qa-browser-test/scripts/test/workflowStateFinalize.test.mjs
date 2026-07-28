// Run identity and finalization on qa-browser-test's run.json.
//
// Both fields exist for lib/run-trace, and neither existed before:
//
//   run_key       runRegistry.listRuns reads run.json.run_key to give a run a
//                 derived id. qa-browser-test minted none — its run_id is the
//                 Jira key — so all 20 of its directories fell back to a
//                 directory-name id at migration.
//
//   finalized_at  `grep -rn finalized_at skills/qa-browser-test` returned ZERO
//                 hits. classifyRunStatus keys on it, so every run classified
//                 in_progress or abandoned, checkCompleteness returned
//                 not_yet_evaluated forever (the gate could never fire), and
//                 writeLatestPointer was never reached. The migration dry run
//                 said so out loud: `LATEST POINTERS (0)`.
//
// task.json.status stays the in-pipeline signal and is deliberately NOT
// repurposed — one rule for "is this run over?", read by the shared layer.
import { describe, it, expect } from 'vitest'
import { finishStage, defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/

const taskWith = (stages = {}) => ({ ...defaultTask('BCIN-1', '/plan.md', null, {}), stages })

describe('defaultRun', () => {
  it('mints a run_key so the run has an identity of its own', () => {
    const run = defaultRun('BCIN-1')
    expect(run.run_key).toEqual(expect.any(String))
    expect(run.run_key.length).toBeGreaterThan(0)
  })

  it('mints a DISTINCT key per run — a shared key is what collapsed history', () => {
    expect(defaultRun('BCIN-1').run_key).not.toBe(defaultRun('BCIN-1').run_key)
  })

  it('starts unfinalized rather than absent, so the field is always present', () => {
    expect(defaultRun('BCIN-1').finalized_at).toBeNull()
  })

  it('keeps run_id as the feature key — run_key is additive, not a rename', () => {
    expect(defaultRun('BCIN-1').run_id).toBe('BCIN-1')
  })
})

describe('finishStage stamps finalized_at', () => {
  it('stamps when final_report completes', () => {
    const { run } = finishStage(taskWith(), defaultRun('BCIN-1'), 'final_report')
    expect(run.finalized_at).toMatch(ISO)
  })

  // finishStage's own taskStatus rule closes the run on 'skipped' too, so a
  // finalized_at that only fired on 'completed' would leave a closed run
  // permanently unfinalized — invisible to `latest` and to the gate.
  it('stamps when final_report is SKIPPED — skipped closes the run as well', () => {
    const { task, run } = finishStage(taskWith(), defaultRun('BCIN-1'), 'final_report', {
      status: 'skipped', skipped_reason: 'no failures to report',
    })
    expect(task.status).toBe('completed')
    expect(run.finalized_at).toMatch(ISO)
  })

  it('leaves a non-final stage unfinalized', () => {
    const { run } = finishStage(taskWith(), defaultRun('BCIN-1'), 'execution')
    expect(run.finalized_at).toBeNull()
  })

  it('does not mutate the run it was handed', () => {
    const original = defaultRun('BCIN-1')
    finishStage(taskWith(), original, 'final_report')
    expect(original.finalized_at).toBeNull()
  })

  // A resume that re-runs final_report must not move the timestamp: the run
  // ended when it first ended, and a moving finalized_at would silently reorder
  // a feature's run history.
  it('keeps the FIRST finalization instant when final_report runs again', () => {
    const already = { ...defaultRun('BCIN-1'), finalized_at: '2026-01-01T00:00:00.000Z' }
    const { run } = finishStage(taskWith(), already, 'final_report')
    expect(run.finalized_at).toBe('2026-01-01T00:00:00.000Z')
  })

  // Deliberate, not incidental: the stamp is keyed on the run being CLOSED, not
  // on the stage being final_report. So a post-completion stage (repro_report,
  // suggestion_generation) running against an already-completed run backfills a
  // finalized_at that was never set — which is how a run predating this change
  // becomes visible to `latest` and to the gate instead of staying invisible
  // forever. It still cannot move an existing stamp: the previous test pins that.
  it('backfills an already-completed run when a post-completion stage runs', () => {
    const completed = { ...taskWith(), status: 'completed' }
    const { run } = finishStage(completed, defaultRun('BCIN-1'), 'repro_report')
    expect(run.finalized_at).toMatch(ISO)
  })
})

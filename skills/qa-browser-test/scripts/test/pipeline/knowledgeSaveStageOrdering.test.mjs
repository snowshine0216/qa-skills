// Characterization: the guard order inside pipeline/knowledgeSaveStage.mjs's
// runKnowledgeSave, and the outcomes no other suite constructs the state for.
//
// Written BEFORE that function was decomposed and confirmed green against the
// pre-decomposition 52-line function, so it is evidence about behavior rather than a
// description of the post-split shape.
//
// runStageKnowledgeSave.test.mjs covers three subprocess paths — completed, idempotent
// resume, and a failing finalize. What it does NOT construct is either short-circuit,
// the Phase 1c "captured no durable knowledge" skip, or the reason truncation. Every
// case here returns before `spawnSync`, so none of them shells out.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runKnowledgeSave } from '../../lib/pipeline/knowledgeSaveStage.mjs'
import { classifyFinalizeResult } from '../../lib/pipeline/knowledgeFinalizeOutcome.mjs'
import { defaultTask, saveState } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ks-order-')) })
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

/** State on disk, so the handler's finishStageWithEvent can persist through it. */
async function makeState({ status = 'pending', strategyTestRunDir = null } = {}) {
  const base = defaultTask('KS-ORD', '/p.md', null, {})
  const task = {
    ...base,
    stages: { ...base.stages, knowledge_save: { ...base.stages.knowledge_save, status } },
  }
  const run = { ...defaultRun('KS-ORD'), strategy_test_run_dir: strategyTestRunDir }
  const state = { taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run }
  await saveState(state)
  return state
}

// runKnowledgeSave does NOT persist: it returns the new task/run and its CALLER
// (stageDispatch, via runStageTraced) is what saves. So every assertion below reads the
// RETURNED state — task.json on disk stays 'pending' throughout, which is correct.
const savedStage = (result) => result.task.stages.knowledge_save

/** A strategy-test run dir that has ALREADY been finalized: cost_report.json present,
 *  and deliberately NOT active — that is what a finalized run looks like. */
function finalizedStRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'ks-st-final-'))
  writeFileSync(join(dir, 'cost_report.json'), JSON.stringify({ total: 0 }))
  return dir
}

const PROMOTION_SUMMARY = {
  promoted_count: 3,
  latest_sync_promoted_count: 3,
  cumulative_promoted_count: 0,
  skipped_count: 2,
  skipped_by_reason: { not_non_obvious: ['f-4', 'f-5'] },
  already_promoted: [],
  force_promoted: [
    { finding_id: 'f-1', class: 'iserver-overlay', destination: 'skills/strategy-test/a.md' },
    { finding_id: 'f-2', class: 'dead-spa-paint', destination: 'skills/strategy-test/b.md' },
    { finding_id: 'f-3', class: 'save-as-folder-reseed', destination: 'skills/strategy-test/c.md' },
  ],
}

function writeSyncReport(dir, summary = PROMOTION_SUMMARY) {
  writeFileSync(join(dir, 'sync_report.json'), JSON.stringify(summary))
}

function activeStRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'ks-st-active-'))
  writeFileSync(join(dir, 'run_state.json'), JSON.stringify({ run_id: 'KS-ORD', status: 'active' }))
  return dir
}

describe('runKnowledgeSave — guard order (characterization)', () => {
  // K1/K2: BOTH terminal statuses short-circuit, returning the identical state. `skipped`
  // matters as much as `completed` here: this stage skips on any binding problem, and a
  // re-entry must not retry it into a second skip event.
  it.each(['completed', 'skipped'])('K1: a %s stage returns the identical state', async (status) => {
    const state = await makeState({ status })
    expect(await runKnowledgeSave(state, { runDir })).toBe(state)
  })

  // K3: the idempotent finalize check runs BEFORE the Phase 1c usability assert. The
  // module comment states this is load-bearing, and the discriminating state is exactly
  // a finalized binding: it carries cost_report.json but is no longer `active`, so
  // asserting usability first would turn every legitimate resume into a skip.
  it('K3: a finalized-but-inactive binding completes, it does not skip', async () => {
    const strategyTestRunDir = finalizedStRunDir()
    writeSyncReport(strategyTestRunDir)
    const state = await makeState({ strategyTestRunDir })

    const result = await runKnowledgeSave(state, { runDir })

    expect(savedStage(result).status).toBe('completed')
    expect(savedStage(result).promotion_summary).toEqual(PROMOTION_SUMMARY)
  })

  it('K3b: a fresh successful finalize reads sync_report after the subprocess returns', async () => {
    const strategyTestRunDir = activeStRunDir()
    const state = await makeState({ strategyTestRunDir })
    const spawnFinalize = () => {
      writeSyncReport(strategyTestRunDir)
      return { status: 0, stdout: '{}', stderr: '' }
    }

    const result = await runKnowledgeSave(state, { runDir, spawnFinalize })

    expect(savedStage(result).status).toBe('completed')
    expect(savedStage(result).promotion_summary).toEqual(PROMOTION_SUMMARY)
  })

  it('K3c: a completed finalize with no sync report records unavailable evidence, not false zero counts', async () => {
    const state = await makeState({ strategyTestRunDir: finalizedStRunDir() })

    const result = await runKnowledgeSave(state, { runDir })

    expect(savedStage(result).promotion_summary).toEqual({
      available: false,
      unavailable_reason: 'sync_report.json is missing',
      promoted_count: null,
      latest_sync_promoted_count: null,
      cumulative_promoted_count: null,
      skipped_count: null,
      skipped_by_reason: {},
      already_promoted: [],
      force_promoted: [],
    })
  })

  it('K3e: cumulative promotions come from findings.jsonl and stay distinct from latest-sync', async () => {
    const strategyTestRunDir = finalizedStRunDir()
    writeFileSync(join(strategyTestRunDir, 'sync_report.json'), JSON.stringify({
      promoted_count: 1,
      latest_sync_promoted_count: 1,
      skipped_count: 0,
      skipped_by_reason: {},
      force_promoted: [],
    }))
    const findings = Array.from({ length: 82 }, (_, i) => JSON.stringify({
      finding_id: `f-${i + 1}`,
      promoted_at: '2026-09-10T00:00:00Z',
      captured_at: '2026-09-10T00:00:00Z',
    }))
    writeFileSync(join(strategyTestRunDir, 'findings.jsonl'), `${findings.join('\n')}\n`)
    const state = await makeState({ strategyTestRunDir })

    const result = await runKnowledgeSave(state, { runDir })
    const summary = savedStage(result).promotion_summary

    expect(summary.latest_sync_promoted_count).toBe(1)
    expect(summary.promoted_count).toBe(1)
    expect(summary.cumulative_promoted_count).toBe(82)
    expect(summary.latest_sync_promoted_count).not.toBe(summary.cumulative_promoted_count)
  })

  it('K3f: already-promoted findings are not relabeled as skipped novelty failures', async () => {
    const strategyTestRunDir = finalizedStRunDir()
    writeFileSync(join(strategyTestRunDir, 'sync_report.json'), JSON.stringify({
      promoted_count: 1,
      skipped_count: 2,
      skipped_by_reason: { not_non_obvious: ['f-1', 'f-2'] },
      force_promoted: [],
    }))
    writeFileSync(join(strategyTestRunDir, 'findings.jsonl'), `${[
      JSON.stringify({ finding_id: 'f-1', promoted_at: '2026-09-10T00:00:00Z' }),
      JSON.stringify({ finding_id: 'f-2' }),
    ].join('\n')}\n`)
    const state = await makeState({ strategyTestRunDir })

    const result = await runKnowledgeSave(state, { runDir })
    const summary = savedStage(result).promotion_summary

    expect(summary.skipped_by_reason).toEqual({ not_non_obvious: ['f-2'] })
    expect(summary.skipped_count).toBe(1)
    expect(summary.already_promoted).toEqual(['f-1'])
    expect(summary.cumulative_promoted_count).toBe(1)
    expect(summary.latest_sync_promoted_count).toBe(1)
  })

  it('K3d: a completed finalize with an invalid sync report schema records unavailable evidence', async () => {
    const strategyTestRunDir = finalizedStRunDir()
    writeFileSync(join(strategyTestRunDir, 'sync_report.json'), JSON.stringify({
      promoted_count: 'three',
      skipped_count: 0,
      skipped_by_reason: {},
      force_promoted: [],
    }))
    const state = await makeState({ strategyTestRunDir })

    const result = await runKnowledgeSave(state, { runDir })

    expect(savedStage(result).promotion_summary).toEqual({
      available: false,
      unavailable_reason: 'sync_report.json is unreadable',
      promoted_count: null,
      latest_sync_promoted_count: null,
      cumulative_promoted_count: null,
      skipped_count: null,
      skipped_by_reason: {},
      already_promoted: [],
      force_promoted: [],
    })
  })

  // K4: Phase 1c (BCIN-8194) — an unusable binding is LOUD. It is recorded in task.json
  // with a real reason rather than being a silent no-op, which is how a whole run's
  // findings were once lost. A run.json with no binding at all is the simplest unusable
  // case.
  it('K4: an absent binding skips with a recorded reason, not silently', async () => {
    const state = await makeState({ strategyTestRunDir: null })

    const result = await runKnowledgeSave(state, { runDir })

    expect(savedStage(result).status).toBe('skipped')
    const reason = savedStage(result).skipped_reason
    expect(reason).toBeTruthy()
    expect(reason.length).toBeLessThanOrEqual(300)
    // First line only — the assert's message is multi-line and the rest is remediation
    // detail that belongs on stderr, not in task.json.
    expect(reason).not.toContain('\n')
  })

  // K5: a binding pointing at a directory that does not exist is unusable for a
  // different reason than an absent one, and must still be reported rather than crash.
  it('K5: a binding pointing nowhere skips with a recorded reason', async () => {
    const state = await makeState({ strategyTestRunDir: join(tmpdir(), 'ks-does-not-exist-xyz') })

    const result = await runKnowledgeSave(state, { runDir })

    expect(savedStage(result).status).toBe('skipped')
    expect(savedStage(result).skipped_reason).toBeTruthy()
  })
})

// classifyFinalizeResult is pure, so its two failure shapes are unit-testable directly —
// which matters because NOTHING exercised them. The suite's only finalize-failure test,
// runStageKnowledgeSave.test.mjs's "marks stage skipped with reason when finalize fails
// (non-fatal)", corrupts run_state.json to invalid JSON; that makes
// assertStrategyTestRunUsable throw, so it takes the Phase 1c binding branch and never
// reaches this classifier at all. Its NAME says finalize; its FIXTURE discriminates the
// binding guard. Found by probing: disarming `result.status !== 0` left the suite green.
describe('classifyFinalizeResult — the two failure shapes', () => {
  const ctx = { stCli: '/bin/st', strategyTestRunDir: '/st/run', repoRoot: '/repo' }

  it('F1: success is null — nothing to report', () => {
    expect(classifyFinalizeResult({ status: 0 }, ctx)).toBeNull()
  })

  // F2: SIGTERM is a TIMEOUT, not a failure. A 30-minute finalize that was killed has not
  // failed — it has not finished — and the operator is told to check on it, not to read an
  // error. The distinction is the whole reason this is two branches.
  it('F2: a SIGTERM is reported as a timeout, and outranks the status check', () => {
    const out = classifyFinalizeResult({ signal: 'SIGTERM', status: 1 }, ctx)
    expect(out.reason).toBe('finalize timed out after 30 minutes')
    expect(out.logLines.join('\n')).toMatch(/timed out after 30 minutes — check status/)
  })

  // F3: a non-zero exit reports the first line of whatever the subprocess said, capped at
  // 200 — task.json is an index into the log, not a copy of it — plus a runnable retry.
  it('F3: a non-zero exit reports the first stderr line and a retry command', () => {
    const out = classifyFinalizeResult(
      { status: 2, stderr: 'boom: it broke\nstack frame\nmore stack', stdout: '' }, ctx)
    expect(out.reason).toBe('boom: it broke')
    expect(out.logLines[0]).toBe('[knowledge_save] finalize failed: boom: it broke')
    expect(out.logLines[1]).toContain('/bin/st finalize /st/run --repo-root /repo --json')
  })

  it('F4: the recorded reason is capped at 200 characters', () => {
    const out = classifyFinalizeResult({ status: 2, stderr: 'x'.repeat(500) }, ctx)
    expect(out.reason).toHaveLength(200)
  })

  // F5: spawnSync surfaces a launch failure (ENOENT) as `error` with a null status, and
  // that must still be reported rather than read as success.
  it('F5: a spawn error with null status is still a failure', () => {
    const out = classifyFinalizeResult({ status: null, error: new Error('spawn ENOENT') }, ctx)
    expect(out.reason).toBe('spawn ENOENT')
  })
})

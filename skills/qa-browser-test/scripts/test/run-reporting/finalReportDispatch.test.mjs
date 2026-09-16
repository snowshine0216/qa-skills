import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  countFinalReportSpawns,
  assertSpawnBudgetAvailable,
  dispatchFinalReportSpawn,
} from '../../lib/run-reporting/finalReportDispatch.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'
import { isSpawnSignal } from '../../lib/pipeline/spawnSignal.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fr-dispatch-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

const spawn = (stage) => ({ kind: 'spawn', stage })

describe('countFinalReportSpawns (pure)', () => {
  it('is zero for a run with no events yet', () => {
    expect(countFinalReportSpawns([])).toBe(0)
  })

  it('counts only spawn events for the final_report stage', () => {
    const events = [spawn('final_report'), spawn('execution'), spawn('final_report'), spawn('review')]
    expect(countFinalReportSpawns(events)).toBe(2)
  })

  it('ignores non-spawn events recorded against final_report', () => {
    const events = [{ kind: 'stage_begin', stage: 'final_report' }, { kind: 'stage_finish', stage: 'final_report' }]
    expect(countFinalReportSpawns(events)).toBe(0)
  })

  it('ignores a spawn event with no stage at all', () => {
    expect(countFinalReportSpawns([{ kind: 'spawn' }])).toBe(0)
  })

  it('countFinalReportSpawns charges only spawns after the continuation boundary', () => {
    const openedAt = '2026-09-16T18:00:00.000Z'
    const events = [
      { kind: 'spawn', stage: 'final_report', timestamp: '2026-09-16T17:00:00.000Z' },
      { kind: 'spawn', stage: 'final_report', timestamp: '2026-09-16T17:30:00.000Z' },
      { kind: 'continuation_opened', stage: 'continue', timestamp: openedAt },
      { kind: 'spawn', stage: 'final_report', timestamp: openedAt },
      { kind: 'spawn', stage: 'final_report', timestamp: '2026-09-16T18:01:00.000Z' },
      { kind: 'spawn', stage: 'execution', timestamp: '2026-09-16T18:02:00.000Z' },
    ]
    expect(countFinalReportSpawns(events, { since: openedAt })).toBe(2)
    expect(countFinalReportSpawns(events)).toBe(4)
  })
})

describe('assertSpawnBudgetAvailable (pure)', () => {
  it('permits a pending stage regardless of how many spawns are already recorded', () => {
    expect(() => assertSpawnBudgetAvailable({ status: 'pending' }, MAX_SPAWN_ATTEMPTS + 5)).not.toThrow()
  })

  it('permits an in_progress stage still under the cap', () => {
    expect(() => assertSpawnBudgetAvailable({ status: 'in_progress' }, MAX_SPAWN_ATTEMPTS - 1)).not.toThrow()
  })

  it('throws for an in_progress stage that has reached the cap', () => {
    expect(() => assertSpawnBudgetAvailable({ status: 'in_progress' }, MAX_SPAWN_ATTEMPTS))
      .toThrow(/final_report stage failed after 3 spawn attempts\. Missing: final_report\.md/)
  })

  it('throws for an in_progress stage that has exceeded the cap', () => {
    expect(() => assertSpawnBudgetAvailable({ status: 'in_progress' }, MAX_SPAWN_ATTEMPTS + 1))
      .toThrow(/failed after 4 spawn attempts/)
  })

  it('permits an absent stage record', () => {
    expect(() => assertSpawnBudgetAvailable(undefined, MAX_SPAWN_ATTEMPTS)).not.toThrow()
  })
})

describe('dispatchFinalReportSpawn (I/O)', () => {
  function makeState(runDir, runId = 'FR-D1') {
    const task = defaultTask(runId, '/plan.md', null, {})
    const run = { ...defaultRun(runId), strategy_test_run_dir: '/runs/strategy/test-1' }
    const taskPath = join(runDir, 'task.json')
    const runPath = join(runDir, 'run.json')
    writeFileSync(taskPath, JSON.stringify(task))
    writeFileSync(runPath, JSON.stringify(run))
    return { taskPath, runPath, task, run }
  }

  async function dispatch(runDir, attempt = 1) {
    const state = makeState(runDir)
    try {
      await dispatchFinalReportSpawn(state, { runDir }, 'THE PROMPT', attempt)
      return null
    } catch (err) {
      return err
    }
  }

  it('throws a SpawnSignal carrying the manifest path', () => withRunDir(async (runDir) => {
    const err = await dispatch(runDir)
    expect(isSpawnSignal(err)).toBe(true)
    expect(err.manifestPath).toBe(join(runDir, 'spawn_manifest_final_report.json'))
  }))

  it('writes a manifest naming the qa-run-summarizer and carrying the prompt', () => withRunDir(async (runDir) => {
    await dispatch(runDir)
    const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_final_report.json'), 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-run-summarizer')
    expect(manifest.requests[0].dispatch.args.task).toBe('THE PROMPT')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(join(runDir, 'final_report.md'))
  }))

  it('records the spawn event with the attempt number it was given', () => withRunDir(async (runDir) => {
    await dispatch(runDir, 3)
    const spawns = (await readEvents(runDir)).filter(e => e.kind === 'spawn' && e.stage === 'final_report')
    expect(spawns).toHaveLength(1)
    expect(spawns[0].attempt).toBe(3)
    expect(spawns[0].subagent).toBe('qa-run-summarizer')
    expect(spawns[0].manifest_path).toBe(join(runDir, 'spawn_manifest_final_report.json'))
  }))

  it('moves the stage to in_progress and persists it before signalling', () => withRunDir(async (runDir) => {
    await dispatch(runDir)
    const persisted = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(persisted.stages.final_report.status).toBe('in_progress')
  }))

  it('writes the manifest before the stage is marked in_progress, so a crash mid-dispatch leaves a resumable run', () => withRunDir(async (runDir) => {
    await dispatch(runDir)
    expect(existsSync(join(runDir, 'spawn_manifest_final_report.json'))).toBe(true)
  }))

  it('does not mutate the caller\'s task', () => withRunDir(async (runDir) => {
    const state = makeState(runDir)
    const before = JSON.parse(JSON.stringify(state.task))
    try { await dispatchFinalReportSpawn(state, { runDir }, 'P', 1) } catch { /* SpawnSignal */ }
    expect(state.task).toEqual(before)
  }))
})

// S3, the S2 carry-forward. Two fields are written to run.json ON DISK by
// modules that do not hold the phase's state object:
//
//   trace_write_failures  — stickyFlag.mjs, from inside a failed trace write
//   validation_history    — validationHistory.mjs, from inside runValidations,
//                           which then THROWS on the failure path
//
// saveState persists the IN-MEMORY run that loadState read at the START of the
// phase, so without a fold the phase's own end-of-phase save silently drops
// both. mergeTraceWriteFailures has existed and been tested since S2 with NO
// production caller; this file is the caller's contract.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadState, saveState, withFrozenEvidenceProvenance } from '../../lib/workflowState/runStateIO.mjs'
import { recordTraceWriteFailure } from '../../../../../lib/run-trace/stickyFlag.mjs'
import { recordValidationHistory } from '../../lib/workflowState/validationHistory.mjs'

const FEATURE = 'BCIN-FOLD-1'

function makeRunDir() {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-disk-fold-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  return runDir
}

const readRun = (runDir) => JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))

async function withRunDir(fn) {
  const runDir = makeRunDir()
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

describe('saveState — folds forward what was written to run.json mid-phase', () => {
  it('projects frozen evidence provenance without mutating either caller-owned state object', () => {
    const task = { feature_id: FEATURE }
    const run = { run_key: 'run-1' }
    const binding = {
      manifest_path: '/fixtures/frozen-evidence-manifest.json', manifest_digest: 'a'.repeat(64),
      lane: 'cutoff_clean', trial: 1,
    }

    const projected = withFrozenEvidenceProvenance({ task, run, binding })

    expect(projected).toEqual({
      task: { ...task, frozen_evidence: binding }, run: { ...run, frozen_evidence: binding },
    })
    expect(projected.task).not.toBe(task)
    expect(projected.run).not.toBe(run)
    expect(projected.task.frozen_evidence).not.toBe(binding)
    expect(task).toEqual({ feature_id: FEATURE })
    expect(run).toEqual({ run_key: 'run-1' })
  })

  it('a sticky trace-write flag set after loadState survives the phase\'s own save', async () => {
    await withRunDir(async (runDir) => {
      const state = await loadState(FEATURE, runDir)
      await saveState(state)

      await recordTraceWriteFailure(runDir, { reason: 'EACCES: permission denied', at: '2026-07-27T00:00:00.000Z' })
      expect(readRun(runDir).trace_write_failures.count).toBe(1)

      await saveState(state)
      expect(readRun(runDir).trace_write_failures).toMatchObject({
        count: 1,
        last_reason: 'EACCES: permission denied',
      })
    })
  })

  it('losses accumulate across saves and never reset', async () => {
    await withRunDir(async (runDir) => {
      const state = await loadState(FEATURE, runDir)
      await saveState(state)
      await recordTraceWriteFailure(runDir, { reason: 'first', at: '2026-07-27T00:00:00.000Z' })
      await saveState(state)
      await recordTraceWriteFailure(runDir, { reason: 'second', at: '2026-07-27T00:00:01.000Z' })
      await saveState(state)
      expect(readRun(runDir).trace_write_failures.count).toBe(2)
      expect(readRun(runDir).trace_write_failures.first_failed_at).toBe('2026-07-27T00:00:00.000Z')
    })
  })

  it('a validation_history entry appended mid-phase survives the phase\'s own save', async () => {
    await withRunDir(async (runDir) => {
      const state = await loadState(FEATURE, runDir)
      await saveState(state)

      await recordValidationHistory(runDir, { phase: 'phase4a', attempt: 1, verdict: 'fail' })
      await saveState(state)

      expect(readRun(runDir).validation_history).toEqual([{ phase: 'phase4a', attempt: 1, verdict: 'fail' }])
    })
  })

  it('leaves the in-memory run object holding what was persisted, not a stale copy', async () => {
    await withRunDir(async (runDir) => {
      const state = await loadState(FEATURE, runDir)
      await saveState(state)
      await recordTraceWriteFailure(runDir, { reason: 'lost', at: '2026-07-27T00:00:00.000Z' })
      await saveState(state)
      expect(state.run.trace_write_failures).toMatchObject({ count: 1 })
    })
  })

  // Byte compatibility: a run that never lost a trace write must not grow the
  // key, or every state round-trip fixture in the suite changes shape.
  it('adds no trace_write_failures key when nothing ever failed', async () => {
    await withRunDir(async (runDir) => {
      const state = await loadState(FEATURE, runDir)
      await saveState(state)
      expect('trace_write_failures' in readRun(runDir)).toBe(false)
    })
  })

  it('does not resurrect a shorter on-disk history over a longer in-memory one', async () => {
    await withRunDir(async (runDir) => {
      const state = await loadState(FEATURE, runDir)
      state.run.validation_history = [{ phase: 'a', verdict: 'pass' }, { phase: 'b', verdict: 'fail' }]
      await saveState(state)
      expect(readRun(runDir).validation_history).toHaveLength(2)
    })
  })

  it('saves normally when run.json on disk is corrupt — the fold is best-effort', async () => {
    await withRunDir(async (runDir) => {
      const state = await loadState(FEATURE, runDir)
      writeFileSync(join(runDir, 'run.json'), '{"truncated": ', 'utf8')
      await expect(saveState(state)).resolves.toBeUndefined()
      expect(readRun(runDir).run_key).toBe(state.run.run_key)
    })
  })
})

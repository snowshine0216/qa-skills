// S3: run.json.validation_history — the field initialised to [] at
// workflowStateDefaults.mjs:135 that NOTHING has ever written. BCIN-8194
// finished with 4 `.rejected-*` rounds and 2 halts on disk and an EMPTY
// validation_history, so the record that would let anyone analyse those
// rounds never existed.
//
// The fold is the load-bearing half. Entries are appended to run.json ON DISK
// (from runValidations, which throws on the failure path and so never reaches
// the phase's own saveState), while saveState persists the IN-MEMORY run that
// loadState read at the START of the phase. Without a merge, the phase's own
// end-of-phase save silently truncates the history back to what it was when
// the phase began — the same shape as the trace_write_failures landmine.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildValidationEntry,
  withValidationEntry,
  mergeValidationHistory,
  recordValidationHistory,
} from '../../lib/workflowState/validationHistory.mjs'

const VALIDATORS_PASS = [{ name: 'draft_shape', ok: true, failures: [] }]
const VALIDATORS_FAIL = [
  { name: 'draft_shape', ok: true, failures: [] },
  { name: 'coverage_preservation', ok: false, failures: ['lost 3 scenarios'] },
]

describe('buildValidationEntry — pure', () => {
  it('verdict is pass only when EVERY validator passed', () => {
    const entry = buildValidationEntry({
      phaseId: 'phase4a', attempt: 2, validators: VALIDATORS_PASS, timestamp: '2026-07-27T00:00:00.000Z',
    })
    expect(entry).toEqual({
      phase: 'phase4a',
      attempt: 2,
      verdict: 'pass',
      at: '2026-07-27T00:00:00.000Z',
      validators: VALIDATORS_PASS,
    })
  })

  it('one failing validator makes the round a fail, and names it', () => {
    const entry = buildValidationEntry({
      phaseId: 'phase6', attempt: 1, validators: VALIDATORS_FAIL, timestamp: '2026-07-27T00:00:00.000Z',
    })
    expect(entry.verdict).toBe('fail')
    expect(entry.validators.filter((v) => !v.ok).map((v) => v.name)).toEqual(['coverage_preservation'])
  })

  // An empty check list is a phase that ran NO validators. Calling that "pass"
  // is the same silent-success bug this step exists to remove.
  it('an empty validator list is not_yet_evaluated, never a free pass', () => {
    const entry = buildValidationEntry({
      phaseId: 'phase2', attempt: 1, validators: [], timestamp: '2026-07-27T00:00:00.000Z',
    })
    expect(entry.verdict).toBe('not_yet_evaluated')
  })

  it('keeps the { phase, verdict } keys the state round-trip fixture already pins', () => {
    const entry = buildValidationEntry({
      phaseId: 'phase3', attempt: 1, validators: VALIDATORS_PASS, timestamp: '2026-07-27T00:00:00.000Z',
    })
    expect(entry).toMatchObject({ phase: 'phase3', verdict: 'pass' })
  })
})

describe('withValidationEntry — pure append', () => {
  it('appends without mutating the input run', () => {
    const run = { validation_history: [{ phase: 'phase3', verdict: 'pass' }] }
    const next = withValidationEntry(run, { phase: 'phase4a', verdict: 'fail' })
    expect(run.validation_history).toHaveLength(1)
    expect(next.validation_history).toHaveLength(2)
    expect(next.validation_history[1]).toEqual({ phase: 'phase4a', verdict: 'fail' })
  })

  it('treats a missing or non-array history as empty rather than throwing', () => {
    expect(withValidationEntry({}, { phase: 'p', verdict: 'pass' }).validation_history).toHaveLength(1)
    expect(withValidationEntry({ validation_history: 'nope' }, { phase: 'p', verdict: 'pass' })
      .validation_history).toHaveLength(1)
  })
})

describe('mergeValidationHistory — the fold that stops saveState truncating the record', () => {
  it('the LONGER history wins: a disk append made during the phase survives saveState', () => {
    const inMemory = { validation_history: [] }
    const onDisk = { validation_history: [{ phase: 'phase4a', verdict: 'fail' }] }
    expect(mergeValidationHistory(inMemory, onDisk).validation_history).toEqual(onDisk.validation_history)
  })

  it('never shrinks a longer in-memory history back to a shorter on-disk one', () => {
    const inMemory = { validation_history: [{ phase: 'a', verdict: 'pass' }, { phase: 'b', verdict: 'fail' }] }
    const onDisk = { validation_history: [{ phase: 'a', verdict: 'pass' }] }
    expect(mergeValidationHistory(inMemory, onDisk).validation_history).toEqual(inMemory.validation_history)
  })

  it('leaves the run byte-identical when neither side has an entry', () => {
    const run = { validation_history: [], other: 1 }
    expect(mergeValidationHistory(run, { validation_history: [] })).toEqual(run)
  })

  it('is a no-op when there is nothing on disk to fold', () => {
    const run = { validation_history: [{ phase: 'a', verdict: 'pass' }] }
    expect(mergeValidationHistory(run, null)).toBe(run)
    expect(mergeValidationHistory(run, 'not-an-object')).toBe(run)
  })
})

describe('recordValidationHistory — the run.json append', () => {
  const withRunDir = async (fn) => {
    const runDir = mkdtempSync(join(tmpdir(), 'fqpo-valhist-'))
    try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
  }
  const readRun = (runDir) => JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))

  it('appends to an existing run.json and preserves every other field', async () => {
    await withRunDir(async (runDir) => {
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: 'k1', validation_history: [] }), 'utf8')
      const result = await recordValidationHistory(runDir, { phase: 'phase4a', verdict: 'fail' })
      expect(result.recorded).toBe(true)
      expect(readRun(runDir)).toEqual({
        run_key: 'k1',
        validation_history: [{ phase: 'phase4a', verdict: 'fail' }],
      })
    })
  })

  // Same refusal contract as stickyFlag.mjs: a reporting path must never mint a
  // run directory (an unfinalized run.json is what --resume resolves against).
  it('refuses to create a run directory that does not exist', async () => {
    const missing = join(tmpdir(), 'fqpo-valhist-does-not-exist-9f3a')
    const result = await recordValidationHistory(missing, { phase: 'p', verdict: 'pass' })
    expect(result.recorded).toBe(false)
    expect(result.reason).toMatch(/does not exist/)
  })

  it('leaves a corrupt run.json untouched — it is evidence, not a slot to overwrite', async () => {
    await withRunDir(async (runDir) => {
      writeFileSync(join(runDir, 'run.json'), '{"truncated": ', 'utf8')
      const result = await recordValidationHistory(runDir, { phase: 'p', verdict: 'pass' })
      expect(result.recorded).toBe(false)
      expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe('{"truncated": ')
    })
  })

  it('never throws, so a failed history append cannot break the phase', async () => {
    await withRunDir(async (runDir) => {
      writeFileSync(join(runDir, 'run.json'), '{"truncated": ', 'utf8')
      await expect(recordValidationHistory(runDir, { phase: 'p', verdict: 'pass' })).resolves.toBeDefined()
    })
  })
})

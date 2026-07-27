// S3: gate records + the run.json.validation_history that has never been
// written. BCIN-8194 finalized with validation_history: [] alongside 4
// `.rejected-*` round outputs and 2 halt artifacts on disk — the rounds were
// preserved, the record of what rejected them was not.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordValidationOutcome } from '../../lib/postValidate/validationTrace.mjs'
import { runValidations } from '../../lib/postValidate/validationRunner.mjs'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'

const PASSED = [{ name: 'draft_shape', ok: true, failures: [] }]
const MIXED = [
  { name: 'draft_shape', ok: true, failures: [] },
  { name: 'coverage_preservation', ok: false, failures: ['lost 3 scenarios', 'lost the JST'] },
]

function makeRunDir(files = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'fqpo-validation-trace-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  for (const [name, body] of Object.entries(files)) writeFileSync(join(runDir, name), body, 'utf8')
  return runDir
}

function readTrace(runDir) {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

const gates = (runDir) => readTrace(runDir).filter((r) => r.kind === 'gate')
const history = (runDir) => JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).validation_history

async function withRunDir(files, fn) {
  const runDir = makeRunDir(files)
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

describe('recordValidationOutcome — one gate record per validator', () => {
  it('names each validator and carries its failures as violations', async () => {
    await withRunDir({ 'run.json': '{"validation_history":[]}' }, async (runDir) => {
      await recordValidationOutcome(runDir, 'phase6', MIXED)
      expect(gates(runDir).map((r) => [r.gate, r.verdict])).toEqual([
        ['draft_shape', 'pass'],
        ['coverage_preservation', 'fail'],
      ])
      expect(gates(runDir)[1].violations).toEqual(['lost 3 scenarios', 'lost the JST'])
    })
  })

  it('every gate record passes validateRecord — a refused record is a trace loss', async () => {
    await withRunDir({ 'run.json': '{"validation_history":[]}' }, async (runDir) => {
      await recordValidationOutcome(runDir, 'phase6', MIXED)
      const records = gates(runDir)
      expect(records).toHaveLength(2)
      for (const record of records) expect(validateRecord(record)).toEqual([])
    })
  })

  it('adopts the attempt run.sh already opened in cost_events', async () => {
    const events = '{"kind":"start","stage":"phase4a","attempt":4,"timestamp":"2026-07-27T00:00:00.000Z","lifecycle":"open"}\n'
    await withRunDir({ 'run.json': '{"validation_history":[]}', 'cost_events.jsonl': events }, async (runDir) => {
      await recordValidationOutcome(runDir, 'phase4a', PASSED)
      expect(gates(runDir).every((r) => r.attempt === 4)).toBe(true)
      expect(history(runDir)[0].attempt).toBe(4)
    })
  })

  it('appends exactly one validation_history entry per round, not one per validator', async () => {
    await withRunDir({ 'run.json': '{"validation_history":[]}' }, async (runDir) => {
      await recordValidationOutcome(runDir, 'phase6', MIXED)
      expect(history(runDir)).toHaveLength(1)
      expect(history(runDir)[0]).toMatchObject({ phase: 'phase6', verdict: 'fail' })
    })
  })

  it('accumulates across rounds', async () => {
    await withRunDir({ 'run.json': '{"validation_history":[]}' }, async (runDir) => {
      await recordValidationOutcome(runDir, 'phase4a', MIXED)
      await recordValidationOutcome(runDir, 'phase4a', PASSED)
      expect(history(runDir).map((e) => e.verdict)).toEqual(['fail', 'pass'])
    })
  })

  it('never throws — a broken reporting channel cannot break post-validation', async () => {
    const missing = join(tmpdir(), 'fqpo-validation-trace-absent-3d71')
    await expect(recordValidationOutcome(missing, 'phase6', MIXED)).resolves.toBeUndefined()
  })
})

describe('runValidations — the record survives the halt it is recording', () => {
  // This is the case that matters. haltOnValidationFailure THROWS, so the phase
  // never reaches its own saveState; if the history were only written in memory
  // it would be lost precisely on the rounds worth analysing.
  it('a rejected round leaves validation_history non-empty even though it throws', async () => {
    await withRunDir({
      'run.json': '{"validation_history":[]}',
      'task.json': JSON.stringify({ feature_id: 'BCIN-VAL-1' }),
    }, async (runDir) => {
      await expect(runValidations('phase4a', runDir, [
        { label: 'Coverage preservation', result: { ok: false, failures: ['lost 3 scenarios'], warnings: [] } },
      ])).rejects.toThrow(/HALT_REASON: validation-failed/)

      expect(history(runDir)).toHaveLength(1)
      expect(history(runDir)[0]).toMatchObject({ phase: 'phase4a', verdict: 'fail' })
      expect(gates(runDir).map((r) => [r.gate, r.verdict])).toEqual([['coverage_preservation', 'fail']])
    })
  })

  it('a passing round is recorded too, so a clean run is distinguishable from an untested one', async () => {
    await withRunDir({
      'run.json': '{"validation_history":[]}',
      'task.json': JSON.stringify({ feature_id: 'BCIN-VAL-1' }),
    }, async (runDir) => {
      await runValidations('phase4a', runDir, [
        { label: 'Coverage preservation', result: { ok: true, failures: [], warnings: [] } },
      ])
      expect(history(runDir)[0]).toMatchObject({ phase: 'phase4a', verdict: 'pass' })
    })
  })

  it('still writes eval/<phase>_post_validation.json byte-for-byte as before', async () => {
    await withRunDir({
      'run.json': '{"validation_history":[]}',
      'task.json': JSON.stringify({ feature_id: 'BCIN-VAL-1' }),
    }, async (runDir) => {
      await runValidations('phase4a', runDir, [
        { label: 'Coverage preservation', result: { ok: true, failures: [], warnings: [] } },
      ])
      expect(JSON.parse(readFileSync(join(runDir, 'eval', 'phase4a_post_validation.json'), 'utf8'))).toEqual({
        ok: true,
        validators: [{ name: 'coverage_preservation', ok: true, failures: [] }],
      })
    })
  })

  it('runs and halts identically when there is no run.json to append to', async () => {
    await withRunDir({ 'task.json': JSON.stringify({ feature_id: 'BCIN-VAL-1' }) }, async (runDir) => {
      await expect(runValidations('phase4a', runDir, [
        { label: 'Coverage preservation', result: { ok: false, failures: ['x'], warnings: [] } },
      ])).rejects.toThrow(/HALT_REASON: validation-failed/)
    })
  })
})

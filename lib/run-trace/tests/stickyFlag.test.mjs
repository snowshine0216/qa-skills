// The self-reporting half of plan decision 6.
//
// Trace writes are NON-FATAL — trace must never become the thing that breaks a
// run. That guarantee is exactly what makes trace loss silent, so the loss has
// to report itself through a channel that does not depend on the channel that
// just failed: stdout, plus a sticky flag in run.json (a different file, written
// by a different module — lib/json-io.mjs's atomic writer, not a raw append).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  recordTraceWriteFailure,
  readTraceWriteFailures,
  mergeTraceWriteFailures,
} from '../stickyFlag.mjs'

let runDir

const readRunJson = () => JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))

beforeEach(() => {
  runDir = realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-sticky-')))
})

afterEach(() => {
  rmSync(runDir, { recursive: true, force: true })
})

describe('recordTraceWriteFailure', () => {
  it('sets the flag on an existing run.json without disturbing anything else in it', async () => {
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_key: 'bd9fc994', started_at: '2026-07-24T08:46:16Z', finalized_at: null, advisories: ['keep me'],
    }))

    await recordTraceWriteFailure(runDir, { reason: 'EACCES appending trace.jsonl', at: '2026-07-24T09:00:00.000Z' })

    const run = readRunJson()
    expect(run.run_key).toBe('bd9fc994')
    expect(run.advisories).toEqual(['keep me'])
    expect(run.trace_write_failures).toMatchObject({
      count: 1,
      first_failed_at: '2026-07-24T09:00:00.000Z',
      last_failed_at: '2026-07-24T09:00:00.000Z',
      last_reason: 'EACCES appending trace.jsonl',
    })
  })

  // This refusal is the ONE place that reports on an unreadable run.json, and
  // run.json is where "the trace could not be written" lives. Its sentence used
  // `error.code || error.message`, which is right for ENOENT and wrong for a
  // parse failure: once that error carried a code, the refusal printed the class
  // label and dropped the path, the byte count and empty-vs-truncated.
  it('names the truncated run.json in its refusal rather than a bare error code', async () => {
    writeFileSync(join(runDir, 'run.json'), '{"run_key": "bd9fc9')

    const result = await recordTraceWriteFailure(runDir, { reason: 'EACCES', at: '2026-07-24T09:00:00.000Z' })

    expect(result.recorded).toBe(false)
    expect(result.reason).toContain('run.json is unreadable')
    expect(result.reason).toContain(join(runDir, 'run.json'))
    expect(result.reason).not.toContain('JSON_PARSE_FAILED')
    // The truncated file is evidence of the crash being investigated.
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe('{"run_key": "bd9fc9')
  })

  it('accumulates — the flag counts every loss, not just the last one', async () => {
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: 'bd9fc994' }))

    await recordTraceWriteFailure(runDir, { reason: 'first', at: '2026-07-24T09:00:00.000Z' })
    await recordTraceWriteFailure(runDir, { reason: 'second', at: '2026-07-24T09:05:00.000Z' })

    expect(readRunJson().trace_write_failures).toMatchObject({
      count: 2,
      first_failed_at: '2026-07-24T09:00:00.000Z',
      last_failed_at: '2026-07-24T09:05:00.000Z',
      last_reason: 'second',
    })
  })

  it('creates a stub run.json when the run died before its first save', async () => {
    // loadState merges disk state OVER fresh defaults, so a stub carrying only
    // this key is picked up intact on the next phase rather than discarded.
    await recordTraceWriteFailure(runDir, { reason: 'ENOSPC', at: '2026-07-24T09:00:00.000Z' })
    expect(readRunJson().trace_write_failures.count).toBe(1)
  })

  it('refuses to conjure a run directory that does not exist', async () => {
    // writeJsonAtomic mkdir -p's its target. Left unguarded, a trace write into
    // a pruned or mistyped run dir would MINT one — and a directory holding a
    // run.json with no finalized_at enumerates as an unfinalized run, which is
    // the state --resume resolves against. A reporting path must never create
    // a run that never existed.
    const missing = join(runDir, 'gone')
    const result = await recordTraceWriteFailure(missing, { reason: 'x', at: '2026-07-24T09:00:00.000Z' })

    expect(existsSync(missing)).toBe(false)
    expect(result.recorded).toBe(false)
    expect(result.reason).toMatch(/run directory/i)
  })

  it('never throws, even when run.json is unparseable', async () => {
    writeFileSync(join(runDir, 'run.json'), '{ truncated mid-writ')
    await expect(recordTraceWriteFailure(runDir, { reason: 'x', at: '2026-07-24T09:00:00.000Z' }))
      .resolves.toBeDefined()
  })

  it('does not clobber a corrupt run.json — a broken state file is evidence, not scratch space', async () => {
    writeFileSync(join(runDir, 'run.json'), '{ truncated mid-writ')
    await recordTraceWriteFailure(runDir, { reason: 'x', at: '2026-07-24T09:00:00.000Z' })
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe('{ truncated mid-writ')
  })
})

describe('readTraceWriteFailures', () => {
  it('returns null when nothing has been lost', async () => {
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: 'bd9fc994' }))
    expect(await readTraceWriteFailures(runDir)).toBeNull()
    expect(await readTraceWriteFailures(join(runDir, 'nope'))).toBeNull()
  })

  it('reads back exactly what was recorded', async () => {
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: 'bd9fc994' }))
    await recordTraceWriteFailure(runDir, { reason: 'EACCES', at: '2026-07-24T09:00:00.000Z' })
    expect(await readTraceWriteFailures(runDir)).toMatchObject({ count: 1, last_reason: 'EACCES' })
  })

  // This function is the gate's INDEPENDENT ORACLE for trace loss. "I could not
  // read the file that records the loss" and "no loss was recorded" are the two
  // answers that must never collapse into one another, and a
  // `.catch(() => null)` here collapsed them — the same shape, in the same
  // subsystem, as the reportIo.mjs read that made the whole gate stand down on
  // a corrupt run.json.
  it('throws, attributed, rather than reporting no failures for a run.json it could not read', async () => {
    writeFileSync(join(runDir, 'run.json'), '{"trace_write_failur')

    await expect(readTraceWriteFailures(runDir)).rejects.toThrow(/not parsable JSON/)
    await expect(readTraceWriteFailures(runDir)).rejects.toThrow('run.json')
  })
})

describe('mergeTraceWriteFailures (pure)', () => {
  // The flag is written to run.json ON DISK, but saveState persists the
  // IN-MEMORY run object that loadState read at the start of the phase. Any full
  // rewrite between the failure and the next load therefore drops the flag. This
  // pure merge is the fold that closes that window; S3 wires it into the
  // dispatch path, where saveState is already being touched.
  it('carries an on-disk flag back into an in-memory run that predates it', () => {
    const inMemory = { run_key: 'bd9fc994', advisories: [] }
    const onDisk = { count: 2, first_failed_at: 'a', last_failed_at: 'b', last_reason: 'EACCES' }

    expect(mergeTraceWriteFailures(inMemory, onDisk)).toEqual({
      run_key: 'bd9fc994', advisories: [], trace_write_failures: onDisk,
    })
  })

  it('keeps the higher count when both sides have one — losses accumulate, they do not reset', () => {
    const inMemory = { trace_write_failures: { count: 3, first_failed_at: 'a', last_failed_at: 'c', last_reason: 'in-mem' } }
    const onDisk = { count: 1, first_failed_at: 'a', last_failed_at: 'b', last_reason: 'disk' }
    expect(mergeTraceWriteFailures(inMemory, onDisk).trace_write_failures.count).toBe(3)
    expect(mergeTraceWriteFailures({ trace_write_failures: onDisk }, inMemory.trace_write_failures)
      .trace_write_failures.count).toBe(3)
  })

  it('is a no-op when nothing was ever lost', () => {
    const run = { run_key: 'bd9fc994' }
    expect(mergeTraceWriteFailures(run, null)).toEqual(run)
  })

  it('never mutates its input', () => {
    const run = { run_key: 'bd9fc994', advisories: [] }
    const snapshot = JSON.parse(JSON.stringify(run))
    mergeTraceWriteFailures(run, { count: 1, first_failed_at: 'a', last_failed_at: 'a', last_reason: 'x' })
    expect(run).toEqual(snapshot)
  })
})

describe('the flag survives a full run.json rewrite when the fold is applied', () => {
  it('is lost without the fold and kept with it', async () => {
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: 'bd9fc994' }))
    const loadedAtPhaseStart = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))

    await recordTraceWriteFailure(runDir, { reason: 'EACCES', at: '2026-07-24T09:00:00.000Z' })
    const onDisk = await readTraceWriteFailures(runDir)

    // A naive end-of-phase save writes back what loadState read: flag gone.
    expect(loadedAtPhaseStart.trace_write_failures).toBeUndefined()
    // Folded first: flag kept.
    expect(mergeTraceWriteFailures(loadedAtPhaseStart, onDisk).trace_write_failures.count).toBe(1)
  })
})

describe('directory hygiene', () => {
  it('leaves no temp files behind after an atomic write', async () => {
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: 'bd9fc994' }))
    await recordTraceWriteFailure(runDir, { reason: 'x', at: '2026-07-24T09:00:00.000Z' })

    const { readdirSync } = await import('node:fs')
    expect(readdirSync(runDir).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })
})

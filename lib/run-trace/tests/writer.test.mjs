// Trace writer — the I/O boundary, exercised against real temp directories.
//
// The contract that matters is NEGATIVE: nothing this module does may change
// what the pipeline computes or how it fails. Plan blind spot 10 — "trace can
// become the thing that breaks runs" — so every failure mode below asserts the
// wrapped call's return value and throw behaviour are byte-identical to calling
// it directly, and that appendTrace itself never throws.
//
// Append-only JSONL rather than a shared tracer object because each phase is its
// own OS process; there is nothing in memory for a second process to join.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, realpathSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateRecord } from '../schema.mjs'
import { buildStageRecord, buildStepRecord } from '../events.mjs'
import { appendTrace, appendTraceSync, traceStep, TRACE_FILENAME } from '../writer.mjs'

const STAGE = { stage: 'phase_0_runtime_setup', attempt: 1 }
const AT = '2026-07-24T08:46:16.281Z'

let runDir

const tracePath = () => join(runDir, TRACE_FILENAME)
const traceLines = () => readFileSync(tracePath(), 'utf8').split('\n').filter(Boolean)
const traceRecords = () => traceLines().map((line) => JSON.parse(line))

beforeEach(() => {
  runDir = realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-writer-')))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: 'bd9fc994', finalized_at: null }))
})

afterEach(() => {
  try { chmodSync(runDir, 0o755) } catch { /* already writable */ }
  rmSync(runDir, { recursive: true, force: true })
})

describe('appendTrace — JSONL shape', () => {
  it('writes one JSON object per line, newline-terminated', async () => {
    await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))

    const raw = readFileSync(tracePath(), 'utf8')
    expect(raw.endsWith('\n')).toBe(true)
    expect(raw.split('\n').filter(Boolean)).toHaveLength(1)
    expect(JSON.parse(raw)).toMatchObject({ kind: 'stage', lifecycle: 'open', stage: STAGE.stage, attempt: 1 })
  })

  it('appends in call order and never rewrites an earlier line', async () => {
    await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
    await appendTrace(runDir, buildStepRecord({ ...STAGE, timestamp: AT, name: 'load_env', status: 'ok' }))
    await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'close' }))

    expect(traceRecords().map((record) => record.kind)).toEqual(['stage', 'step', 'stage'])
    expect(traceRecords().every((record) => validateRecord(record).length === 0)).toBe(true)
  })

  it('stamps run_id from the run directory name when the caller does not supply one', async () => {
    const runsRoot = join(runDir, 'runs')
    const minted = join(runsRoot, '20260724T084616Z-bd9fc994')
    mkdirSync(minted, { recursive: true })

    await appendTrace(minted, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))

    const record = JSON.parse(readFileSync(join(minted, TRACE_FILENAME), 'utf8'))
    expect(record.run_id).toBe('20260724T084616Z-bd9fc994')
  })

  it('keeps a run_id the caller did supply', async () => {
    await appendTrace(runDir, buildStageRecord({ ...STAGE, runId: 'explicit-id', timestamp: AT, lifecycle: 'open' }))
    expect(traceRecords()[0].run_id).toBe('explicit-id')
  })

  it('reports success so a caller that wants to know can ask', async () => {
    const result = await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
    expect(result).toMatchObject({ written: true, errors: [] })
  })

  it('has a sync twin that produces byte-identical lines', async () => {
    await appendTrace(runDir, buildStepRecord({ ...STAGE, runId: 'r', timestamp: AT, name: 'a', status: 'ok' }))
    const asyncLine = traceLines()[0]

    rmSync(tracePath())
    appendTraceSync(runDir, buildStepRecord({ ...STAGE, runId: 'r', timestamp: AT, name: 'a', status: 'ok' }))

    expect(traceLines()[0]).toBe(asyncLine)
  })
})

describe('appendTraceSync — noFollow', () => {
  const record = () => buildStepRecord({ ...STAGE, runId: 'r', timestamp: AT, name: 'a', status: 'ok' })
  const plant = () => {
    const target = join(runDir, 'elsewhere.jsonl')
    writeFileSync(target, '')
    symlinkSync(target, tracePath())
    return target
  }

  it('refuses a trace.jsonl that is a symlink and leaves its target alone', () => {
    const target = plant()
    const result = appendTraceSync(runDir, record(), { noFollow: true })
    expect(result.written).toBe(false)
    expect(readFileSync(target, 'utf8')).toBe('')
  })

  it('appends to a regular trace.jsonl, byte-identical to the default write', () => {
    appendTraceSync(runDir, record())
    const plain = traceLines()[0]
    rmSync(tracePath())
    expect(appendTraceSync(runDir, record(), { noFollow: true })).toMatchObject({ written: true, errors: [] })
    appendTraceSync(runDir, record(), { noFollow: true })
    expect(traceLines()).toEqual([plain, plain])
  })

  it('keeps the existing behaviour by default (it follows a symlink)', () => {
    const target = plant()
    expect(appendTraceSync(runDir, record()).written).toBe(true)
    expect(readFileSync(target, 'utf8')).not.toBe('')
  })
})

describe('appendTrace — a malformed record is refused, not written', () => {
  it('refuses a record that does not satisfy the schema and says why', async () => {
    const result = await appendTrace(runDir, { kind: 'scenario', stage: '', attempt: 0 })

    expect(result.written).toBe(false)
    expect(result.errors.join(' ')).toMatch(/kind/)
    expect(existsSync(tracePath())).toBe(false)
  })

  it('records the refusal as a trace loss rather than swallowing it', async () => {
    await appendTrace(runDir, { kind: 'scenario' })
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.trace_write_failures.count).toBe(1)
  })

  it('never throws, whatever it is handed', async () => {
    for (const garbage of [null, undefined, 'text', 42, []]) {
      await expect(appendTrace(runDir, garbage)).resolves.toMatchObject({ written: false })
    }
  })
})

describe('appendTrace — write failure self-reports (plan decision 6)', () => {
  const unwritable = () => {
    // A read-only trace.jsonl: the trace channel fails while run.json — the
    // reporting channel — stays writable. That is the case the sticky flag
    // exists for; an unwritable run DIRECTORY takes both down, which is why
    // stdout is the first channel and not the only backup.
    writeFileSync(tracePath(), '')
    chmodSync(tracePath(), 0o444)
  }

  it('prints a WARN line to stdout', async () => {
    unwritable()
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
      expect(stdout.mock.calls.flat().join(' ')).toMatch(/WARN.*run-trace/)
    } finally {
      stdout.mockRestore()
    }
  })

  it('sets the sticky flag in run.json — a different file, a different writer', async () => {
    unwritable()
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
    } finally {
      stdout.mockRestore()
    }

    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.trace_write_failures).toMatchObject({ count: 1 })
    expect(String(run.trace_write_failures.last_reason)).not.toBe('')
    expect(run.run_key).toBe('bd9fc994')
  })

  it('resolves rather than rejecting — trace must never break a run', async () => {
    unwritable()
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await expect(appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' })))
        .resolves.toMatchObject({ written: false })
    } finally {
      stdout.mockRestore()
    }
  })

  it('stays silent on stdout when nothing failed', async () => {
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
      expect(stdout).not.toHaveBeenCalled()
    } finally {
      stdout.mockRestore()
    }
  })
})

describe('traceStep — wraps a call without changing it', () => {
  it('returns the wrapped value and records an ok step', async () => {
    const result = await traceStep(runDir, { ...STAGE, name: 'fetch_title' }, async () => ({ title: 'Spec' }))

    expect(result).toEqual({ title: 'Spec' })
    expect(traceRecords()[0]).toMatchObject({ kind: 'step', name: 'fetch_title', status: 'ok', reason: null })
  })

  it('rethrows the SAME error object and records a failed step naming the cause', async () => {
    const boom = new Error('EACCES: permission denied')
    let caught
    try {
      await traceStep(runDir, { ...STAGE, name: 'fetch_title' }, async () => { throw boom })
    } catch (error) {
      caught = error
    }

    expect(caught).toBe(boom)
    expect(traceRecords()[0]).toMatchObject({ kind: 'step', name: 'fetch_title', status: 'failed' })
    expect(traceRecords()[0].reason).toMatch(/EACCES: permission denied/)
  })

  it('keeps a synchronous call synchronous', async () => {
    // Several of S4's targets are sync `catch { return null }` sites. Turning
    // them into promises would change caller behaviour, which is the one thing
    // instrumentation is not allowed to do.
    const result = traceStep(runDir, { ...STAGE, name: 'parse_page_id' }, () => 'page-42')
    expect(result).toBe('page-42')
    expect(typeof result.then).not.toBe('function')
    expect(traceRecords()[0]).toMatchObject({ name: 'parse_page_id', status: 'ok' })
  })

  it('propagates a synchronous throw synchronously', () => {
    const boom = new Error('sync boom')
    expect(() => traceStep(runDir, { ...STAGE, name: 'parse_page_id' }, () => { throw boom })).toThrow(boom)
    expect(traceRecords()[0]).toMatchObject({ name: 'parse_page_id', status: 'failed' })
  })

  it('records a duration without inventing one', async () => {
    await traceStep(runDir, { ...STAGE, name: 'fetch_title' }, async () => 'ok')
    expect(traceRecords()[0].duration_ms).toBeGreaterThanOrEqual(0)
  })

  it('lets a classifier name WHICH of several silent returns fired', async () => {
    // The P0 case: confluenceTitleFetcher never throws, it returns null from
    // four distinct points. Wrapping its caller's catch would record ok. The
    // classifier is how a returned value becomes a failed or skipped step
    // carrying the specific return that produced it.
    const classify = (value) => (value === null
      ? { status: 'failed', reason: 'res.ok false: HTTP 404 from confluence' }
      : { status: 'ok' })

    const result = await traceStep(runDir, { ...STAGE, name: 'fetch_confluence_title', classify }, async () => null)

    expect(result).toBeNull()
    expect(traceRecords()[0]).toMatchObject({
      status: 'failed', reason: 'res.ok false: HTTP 404 from confluence',
    })
  })

  it('lets a classifier mark a step skipped', async () => {
    const classify = () => ({ status: 'skipped', reason: 'no seed_confluence_url on the task' })
    await traceStep(runDir, { ...STAGE, name: 'fetch_confluence_title', classify }, async () => null)
    expect(traceRecords()[0]).toMatchObject({ status: 'skipped', reason: 'no seed_confluence_url on the task' })
  })

  it('survives a classifier that itself throws, without disturbing the wrapped call', async () => {
    const classify = () => { throw new Error('bad classifier') }
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await expect(traceStep(runDir, { ...STAGE, name: 'x', classify }, async () => 'value')).resolves.toBe('value')
    } finally {
      stdout.mockRestore()
    }
  })
})

describe('traceStep — behaviour is byte-identical when the trace channel is dead', () => {
  beforeEach(() => {
    writeFileSync(tracePath(), '')
    chmodSync(tracePath(), 0o444)
  })

  it('still returns the wrapped value', async () => {
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await expect(traceStep(runDir, { ...STAGE, name: 'fetch_title' }, async () => ({ title: 'Spec' })))
        .resolves.toEqual({ title: 'Spec' })
    } finally {
      stdout.mockRestore()
    }
  })

  it('still rethrows the same error object', async () => {
    const boom = new Error('EACCES')
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    let caught
    try {
      await traceStep(runDir, { ...STAGE, name: 'fetch_title' }, async () => { throw boom })
    } catch (error) {
      caught = error
    } finally {
      stdout.mockRestore()
    }
    expect(caught).toBe(boom)
  })

  it('still returns a synchronous value synchronously', () => {
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      expect(traceStep(runDir, { ...STAGE, name: 'parse' }, () => 'page-42')).toBe('page-42')
    } finally {
      stdout.mockRestore()
    }
  })

  it('leaves the loss visible in run.json rather than only in the lost trace', async () => {
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await traceStep(runDir, { ...STAGE, name: 'fetch_title' }, async () => 'v')
    } finally {
      stdout.mockRestore()
    }
    expect(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).trace_write_failures.count).toBe(1)
  })
})

describe('an unwritable run DIRECTORY leaves stdout as the only surviving channel', () => {
  // Correction to the plan's stated S2 acceptance ("a forced-unwritable-dir test
  // ... asserts that run.json carries the sticky flag"): that is unsatisfiable as
  // written. run.json lives in the same directory as trace.jsonl, and
  // writeJsonAtomic publishes through a temp file created in the target's own
  // directory — so a directory the process cannot write to takes down the
  // reporting channel along with the traced one.
  //
  // That is not a hole to paper over, it is why decision 6 names stdout FIRST
  // and the sticky flag second. The flag covers the failure specific to
  // trace.jsonl (permissions on that file, a transient ENOSPC, a partial write),
  // which is the common case; stdout covers the rest. What must hold in BOTH is
  // that the wrapped call is untouched.
  beforeEach(() => {
    chmodSync(runDir, 0o555)
  })

  afterEach(() => {
    chmodSync(runDir, 0o755)
  })

  it('still returns the wrapped value and still warns on stdout', async () => {
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await expect(traceStep(runDir, { ...STAGE, name: 'fetch_title' }, async () => 'value')).resolves.toBe('value')
      expect(stdout.mock.calls.flat().join(' ')).toMatch(/WARN.*run-trace/)
    } finally {
      stdout.mockRestore()
    }
  })

  it('reports the flag as un-recordable instead of pretending it landed', async () => {
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      const result = await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
      expect(result.written).toBe(false)
    } finally {
      stdout.mockRestore()
    }

    const { recordTraceWriteFailure } = await import('../stickyFlag.mjs')
    const recorded = await recordTraceWriteFailure(runDir, { reason: 'x', at: AT })
    expect(recorded.recorded).toBe(false)
    expect(recorded.reason).toMatch(/unwritable/i)
  })

  it('leaves run.json exactly as it was — no partial write, no temp file', async () => {
    const before = readFileSync(join(runDir, 'run.json'), 'utf8')
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
    } finally {
      stdout.mockRestore()
    }

    const { readdirSync } = await import('node:fs')
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe(before)
    expect(readdirSync(runDir).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })
})

describe('the writer never mints a run directory', () => {
  it('reports a write into a directory that does not exist instead of creating it', async () => {
    // A phantom run dir holding a run.json with no finalized_at enumerates as an
    // unfinalized run, which is what --resume resolves against. Reporting a
    // failure must never manufacture one.
    const missing = join(runDir, 'not-a-run')
    const stdout = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      const result = await appendTrace(missing, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
      expect(result.written).toBe(false)
    } finally {
      stdout.mockRestore()
    }
    expect(existsSync(missing)).toBe(false)
  })
})

// A crash mid-append leaves a partial line. The next writer must start a new
// one, or one crash costs two records: the truncated one AND the good one glued
// onto it. Reachable in normal operation, because the run most likely to have a
// truncated tail is exactly the run whose next write is a recovery sweep.
describe('appendTrace — a crash-truncated tail does not swallow the next record', () => {
  const PARTIAL = '{"schema_version":1,"kind":"stage","ts":"2026-07-2'

  it('starts a new line when the file does not end in one (async)', async () => {
    writeFileSync(tracePath(), PARTIAL, 'utf8')
    await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'close' }))

    const lines = traceLines()
    expect(lines).toHaveLength(2)
    expect(lines[0]).toBe(PARTIAL)
    expect(JSON.parse(lines[1]).lifecycle).toBe('close')
  })

  it('starts a new line when the file does not end in one (sync)', () => {
    writeFileSync(tracePath(), PARTIAL, 'utf8')
    appendTraceSync(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'close' }))

    const lines = traceLines()
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[1]).lifecycle).toBe('close')
  })

  it('adds NOTHING when the file already ends in a newline — the normal path is unchanged', async () => {
    await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
    const afterFirst = readFileSync(tracePath(), 'utf8')
    await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'close' }))

    const raw = readFileSync(tracePath(), 'utf8')
    expect(raw.startsWith(afterFirst)).toBe(true)
    expect(raw).not.toContain('\n\n')
    expect(traceLines()).toHaveLength(2)
  })

  it('adds nothing to the first record of an empty trace', async () => {
    await appendTrace(runDir, buildStageRecord({ ...STAGE, timestamp: AT, lifecycle: 'open' }))
    expect(readFileSync(tracePath(), 'utf8').startsWith('{')).toBe(true)
  })
})

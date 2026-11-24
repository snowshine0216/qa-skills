// Trace writer — the I/O boundary. Append-only JSONL at <runDir>/trace.jsonl.
//
// Append-only, and one file per run, because of a hard architectural constraint:
// EACH PHASE IS ITS OWN OS PROCESS (run.sh loops run_phase -> node
// runPhase.mjs). There is no shared in-memory tracer for a second process to
// join, and no writer can assume it is the only one. An O_APPEND line write is
// the one primitive that composes safely across them.
//
// The contract is NEGATIVE and it is the whole point of this module: nothing
// here may change what the pipeline computes or how it fails. appendTrace never
// throws; traceStep returns and throws exactly what the call it wraps returned
// and threw, including when the trace channel is dead. Plan blind spot 10 —
// "trace can become the thing that breaks runs" — is guarded by making trace
// loss free, and the resulting silence is paid for by stickyFlag.mjs.
//
// Kept OUT of cost_events.jsonl deliberately (plan decision 14): that file is
// the completeness gate's INDEPENDENT ORACLE and must stay byte-stable.
import { appendFile } from 'node:fs/promises'
import { appendFileSync, closeSync, constants, existsSync, openSync, readSync, statSync, writeSync } from 'node:fs'
import { basename, join } from 'node:path'
import { nowIso } from '../json-io.mjs'
import { validateRecord } from './schema.mjs'
import { buildStepRecord } from './events.mjs'
import { recordTraceWriteFailure, recordTraceWriteFailureSync } from './stickyFlag.mjs'

export const TRACE_FILENAME = 'trace.jsonl'

const isThenable = (value) => Boolean(value) && typeof value.then === 'function'

function describeError(error) {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return `non-Error thrown: ${String(error)}`
}

// run_id defaults to the run directory's own name. Under the S0 layout that IS
// the minted id; under an FQPO_RUN_DIR override it is the best label available,
// and either way it is a fact about where the record was written rather than a
// guess about which run it belongs to.
function stamped(runDir, record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return record
  return record.run_id ? record : { ...record, run_id: basename(runDir) }
}

// A crash mid-append leaves a PARTIAL line with no terminating newline, and the
// next O_APPEND write would glue a perfectly good record onto it — losing two
// records where the crash cost one. Cheap to detect (the file's last byte),
// and the run that hit it is exactly the run whose trace matters most.
function needsLeadingNewline(path) {
  let fd
  try {
    const { size } = statSync(path)
    if (size === 0) return false
    fd = openSync(path, 'r')
    const tail = Buffer.alloc(1)
    readSync(fd, tail, 0, 1, size - 1)
    return tail[0] !== 0x0a
  } catch {
    return false
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

// Refused before the write, not after: an invalid record admitted to the trace
// would break the S6 reducer for every later reader of the same file.
function prepare(runDir, record) {
  if (!existsSync(runDir)) {
    return { line: '', errors: [`run directory does not exist: ${runDir}`] }
  }
  const payload = stamped(runDir, record)
  const errors = validateRecord(payload)
  if (errors.length > 0) return { line: '', errors }
  const prefix = needsLeadingNewline(join(runDir, TRACE_FILENAME)) ? '\n' : ''
  return { line: `${prefix}${JSON.stringify(payload)}\n`, errors: [] }
}

function warn(runDir, reason) {
  // stdout, not stderr: run.sh already routes 2>&1 into the captured output that
  // S3 tees to logs/<phase>-r<n>.log, and the WARN prefix keeps it clear of the
  // SPAWN_MANIFEST protocol lines the same stream carries.
  console.log(`WARN [run-trace] ${runDir}: ${reason}`)
}

export async function appendTrace(runDir, record) {
  const { line, errors } = prepare(runDir, record)
  const reason = errors.length > 0 ? errors.join('; ') : ''

  if (!reason) {
    try {
      await appendFile(join(runDir, TRACE_FILENAME), line, 'utf8')
      return { written: true, errors: [] }
    } catch (error) {
      warn(runDir, describeError(error))
      await recordTraceWriteFailure(runDir, { reason: describeError(error), at: nowIso() })
      return { written: false, errors: [describeError(error)] }
    }
  }

  warn(runDir, reason)
  await recordTraceWriteFailure(runDir, { reason, at: nowIso() })
  return { written: false, errors }
}

// noFollow: append through one O_NOFOLLOW descriptor, so a trace.jsonl that is (or becomes, after a caller's lstat
// check) a symlink is refused instead of followed. Off by default: existing callers keep their behaviour.
function appendNoFollowSync(path, line) {
  const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | constants.O_NOFOLLOW, 0o644)
  try {
    writeSync(fd, line)
  } finally {
    closeSync(fd)
  }
}

export function appendTraceSync(runDir, record, { noFollow = false } = {}) {
  const { line, errors } = prepare(runDir, record)
  const reason = errors.length > 0 ? errors.join('; ') : ''

  if (!reason) {
    try {
      const path = join(runDir, TRACE_FILENAME)
      if (noFollow) appendNoFollowSync(path, line)
      else appendFileSync(path, line, 'utf8')
      return { written: true, errors: [] }
    } catch (error) {
      warn(runDir, describeError(error))
      recordTraceWriteFailureSync(runDir, { reason: describeError(error), at: nowIso() })
      return { written: false, errors: [describeError(error)] }
    }
  }

  warn(runDir, reason)
  recordTraceWriteFailureSync(runDir, { reason, at: nowIso() })
  return { written: false, errors }
}

// A classifier that throws is an INSTRUMENTATION defect, not a step outcome. The
// call demonstrably returned without throwing, so the status stays `ok` — saying
// otherwise would libel the pipeline — and the reason carries the classifier
// failure so the gap is visible instead of silently downgrading to a bare ok.
function classifyOutcome(classify, value) {
  if (typeof classify !== 'function') return { status: 'ok', reason: null }
  try {
    const verdict = classify(value)
    return { status: verdict?.status || 'ok', reason: verdict?.reason ?? null }
  } catch (error) {
    return { status: 'ok', reason: `classifier threw, outcome unclassified: ${describeError(error)}` }
  }
}

function stepRecord({ runId, stage, attempt, name }, { status, reason, startedAt }) {
  return buildStepRecord({
    runId,
    stage,
    attempt,
    name,
    status,
    reason,
    timestamp: nowIso(),
    durationMs: Date.now() - startedAt,
  })
}

/**
 * Wrap one named, independently-failing sub-call and record how it went.
 *
 * `meta.classify(value)` turns a RETURNED value into a failed/skipped verdict.
 * That is not a nicety: the P0 case is `confluenceTitleFetcher`, which never
 * throws and returns null from four distinct points, so a plain try/catch
 * wrapper would faithfully record `status: "ok"` with the title still missing.
 *
 * A synchronous call stays synchronous. Several of S4's targets are sync
 * `catch { return null }` sites, and promoting them to promises would change
 * caller behaviour — the one thing instrumentation is not allowed to do.
 */
export function traceStep(runDir, meta, fn) {
  const startedAt = Date.now()

  const record = (outcome, append) => append(runDir, stepRecord(meta, { ...outcome, startedAt }))
  const onSettled = (value, append) => record(classifyOutcome(meta?.classify, value), append)
  const onThrown = (error, append) => record({ status: 'failed', reason: describeError(error) }, append)

  let result
  try {
    result = fn()
  } catch (error) {
    onThrown(error, appendTraceSync)
    throw error
  }

  if (isThenable(result)) {
    return result.then(
      async (value) => {
        await onSettled(value, appendTrace)
        return value
      },
      async (error) => {
        await onThrown(error, appendTrace)
        throw error
      },
    )
  }

  onSettled(result, appendTraceSync)
  return result
}

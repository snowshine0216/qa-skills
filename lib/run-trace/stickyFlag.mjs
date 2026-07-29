// The self-reporting half of plan decision 6.
//
// Trace writes are NON-FATAL: trace must never become the thing that breaks a
// run (plan blind spot 10). That guarantee is precisely what makes trace loss
// SILENT, so the loss reports itself through two channels that do not depend on
// the one that just failed —
//
//   1. a WARN line on stdout (writer.mjs), which run.sh's `tee` persists to
//      logs/<phase>-r<n>.log from S3 onward;
//   2. a sticky flag in run.json — a DIFFERENT FILE, written by a DIFFERENT
//      writer (lib/json-io.mjs's temp-file + fsync + rename), so a permission
//      or corruption problem specific to trace.jsonl cannot also eat the report.
//
// This module is separate from writer.mjs so that separation is structural
// rather than a comment.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describeReadFailure, readJson, writeJsonAtomic, writeJsonAtomicSync } from '../json-io.mjs'

export const STICKY_FLAG_KEY = 'trace_write_failures'

const runJsonPath = (runDir) => join(runDir, 'run.json')
const refused = (reason) => ({ recorded: false, reason })

function nextFlag(existing, { reason, at }) {
  const previous = existing && typeof existing === 'object' ? existing : null
  return {
    count: Number(previous?.count || 0) + 1,
    first_failed_at: previous?.first_failed_at || at,
    last_failed_at: at,
    last_reason: String(reason ?? '').trim() || 'unspecified trace write failure',
  }
}

/** Pure: `run` with one more loss counted against it. */
export function withTraceWriteFailure(run, detail) {
  return { ...run, [STICKY_FLAG_KEY]: nextFlag(run?.[STICKY_FLAG_KEY], detail) }
}

/**
 * Pure: fold an on-disk flag back into an in-memory run object.
 *
 * Needed because the flag is written to run.json ON DISK while saveState
 * persists the IN-MEMORY run that loadState read at the start of the phase — so
 * any full rewrite between the failure and the next load would drop it. Higher
 * count wins in both directions: losses accumulate, they never reset.
 */
export function mergeTraceWriteFailures(run, onDisk) {
  if (!onDisk || typeof onDisk !== 'object') return run
  const inMemory = run?.[STICKY_FLAG_KEY]
  const winner = Number(inMemory?.count || 0) >= Number(onDisk.count || 0) ? inMemory : onDisk
  return { ...run, [STICKY_FLAG_KEY]: winner }
}

/**
 * The sticky flag out of run.json, or null when nothing recorded one.
 *
 * THROWS, attributed, when run.json exists and cannot be read — it does not
 * degrade to null. This function is the gate's independent oracle for trace
 * loss, so "I could not read the file that records the loss" and "no loss was
 * recorded" are the two answers that must never collapse into one another. The
 * `.catch(() => null)` that used to be here collapsed them, and reportIo.mjs's
 * own copy of that shape is the bug this pass exists to fix; a caller that
 * genuinely wants to tolerate the failure should reach for readJsonOrFailure
 * and say what it found. An ABSENT run.json still answers null — readJson's
 * ENOENT fallback — because a run that never wrote one recorded no failure.
 */
export async function readTraceWriteFailures(runDir) {
  const run = await readJson(runJsonPath(runDir), null)
  return run?.[STICKY_FLAG_KEY] ?? null
}

function readRunJsonSync(runDir) {
  try {
    return JSON.parse(readFileSync(runJsonPath(runDir), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
}

// Two refusals, shared by both variants and both deliberate:
//
//  - A run directory that does not exist is NOT created. writeJsonAtomic
//    mkdir -p's its target, and a directory holding a run.json with no
//    finalized_at enumerates as an unfinalized run — the exact state --resume
//    resolves against. A reporting path must never mint a run that never ran.
//  - An unparseable run.json is NOT overwritten. A truncated state file is
//    evidence of the crash being investigated; replacing it with a stub saying
//    only "a trace write failed" would destroy the more important signal.
function guard(runDir) {
  return existsSync(runDir) ? null : refused(`run directory does not exist: ${runDir}`)
}

const unreadable = (error) => refused(`run.json is unreadable (${describeReadFailure(error)}); left untouched`)
const unwritable = (error) => refused(`run.json is unwritable (${error.code || error.message})`)

/** Record one lost trace write in run.json. Never throws. */
export async function recordTraceWriteFailure(runDir, detail) {
  const blocked = guard(runDir)
  if (blocked) return blocked

  let run
  try {
    run = await readJson(runJsonPath(runDir), {})
  } catch (error) {
    return unreadable(error)
  }

  try {
    await writeJsonAtomic(runJsonPath(runDir), withTraceWriteFailure(run, detail))
    return { recorded: true, reason: '' }
  } catch (error) {
    return unwritable(error)
  }
}

/**
 * Synchronous twin, for the sync half of traceStep. It exists because a
 * fire-and-forget async write from a synchronous instrumentation site is a
 * floating promise that a phase exiting immediately afterwards would never
 * settle — which is exactly the crash case the flag is meant to survive.
 */
export function recordTraceWriteFailureSync(runDir, detail) {
  const blocked = guard(runDir)
  if (blocked) return blocked

  let run
  try {
    run = readRunJsonSync(runDir)
  } catch (error) {
    return unreadable(error)
  }

  try {
    writeJsonAtomicSync(runJsonPath(runDir), withTraceWriteFailure(run, detail))
    return { recorded: true, reason: '' }
  } catch (error) {
    return unwritable(error)
  }
}

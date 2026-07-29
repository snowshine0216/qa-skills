// The I/O boundary around report.mjs: read a run directory, hand the pure
// reducer plain values, write the two files out.
//
// Everything that touches the disk lives HERE so the reducer stays pure and can
// be pointed at a live half-written run and at a fixture with equal confidence.
//
// Deliberately SYNCHRONOUS, like runRegistry.mjs and for the same reason: this
// runs from a phase-dispatch hot path and from a CLI, and a second async
// implementation of the same rules is how the two drift apart.
//
// TRACE HEALTH IS MEASURED HERE, NOT IN THE REDUCER. How many lines failed to
// parse is a fact about the FILE that the file's own contents cannot state — a
// truncated tail is invisible from inside the records that survived it. Pairing
// it with the sticky flag out of run.json gives the gate two independent
// accounts of trace loss, neither of which depends on the trace channel that
// may have died.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { durableRecordFor } from './layout.mjs'
import { buildRunReport } from './report.mjs'
import { describeManagedRun } from './stampProvenance.mjs'
import { STICKY_FLAG_KEY } from './stickyFlag.mjs'
import { TRACE_FILENAME } from './writer.mjs'

export const RUN_REPORT_FILENAME = 'run_report.json'
export const COST_EVENTS_FILENAME = 'cost_events.jsonl'

function readTextOrEmpty(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

// A blank line is not a lost record — an O_APPEND writer that raced left one
// behind, and counting it as damage would report loss on healthy runs.
function parseJsonl(text) {
  const lines = text.split('\n').filter((line) => line.trim() !== '')
  const records = []
  let unparsableLines = 0

  for (const line of lines) {
    try {
      records.push(JSON.parse(line))
    } catch {
      unparsableLines += 1
    }
  }

  return { records, linesTotal: lines.length, unparsableLines }
}

/** `{ records, linesTotal, unparsableLines }` for `<runDir>/trace.jsonl`. Never throws. */
export function readTraceFile(runDir) {
  return parseJsonl(readTextOrEmpty(join(runDir, TRACE_FILENAME)))
}

/**
 * The sticky trace-write-failure flag as a list, whichever shape it is in.
 *
 * A bare object is ONE failure record and becomes a one-element list; an array
 * is passed through; anything else (absent, null, a string someone hand-edited
 * in) is no recorded failure. Never throws, because this runs on the read path
 * of a reducer whose whole job is to keep reporting when the run is damaged.
 */
function normalizeWriteFailures(flag) {
  if (Array.isArray(flag)) return flag
  return flag && typeof flag === 'object' ? [flag] : []
}

/**
 * The gate's independent oracle. Read-only — this file must stay byte-stable.
 *
 * The FILENAME is a parameter (plan decision 3) because the two skills write the
 * same builders' output under different names: qa-plan-orchestrator's
 * `cost_events.jsonl`, qa-browser-test's `events.jsonl`. Renaming either one
 * breaks its writer's idempotency key and every run directory already on disk,
 * for cosmetic symmetry — so the reader adapts instead. There is deliberately NO
 * fallback to the default when the named file is absent: silently reading the
 * other skill's filename would report a run as never having started.
 */
export function readCostEvents(runDir, costEventsFilename = COST_EVENTS_FILENAME) {
  return parseJsonl(readTextOrEmpty(join(runDir, costEventsFilename))).records
}

function readRunJson(runDir) {
  try {
    const parsed = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

/**
 * Everything the reducer needs, plus where the run lives.
 *
 * An UNMANAGED directory — an `FQPO_RUN_DIR` override, an eval sandbox, a
 * pre-migration flat dir — yields null skill/feature/mainRoot rather than a
 * guess. It still gets a report; it just cannot claim a durable slot, because
 * inventing a feature name would file it under a run history it is not part of.
 */
export function collectRunInputs(runDir, { costEventsFilename = COST_EVENTS_FILENAME } = {}) {
  const trace = readTraceFile(runDir)
  const runJson = readRunJson(runDir)
  const managed = describeManagedRun(runDir)

  return {
    runDir,
    skill: managed?.skill ?? null,
    feature: managed?.feature ?? null,
    mainRoot: managed?.mainRoot ?? null,
    runId: managed?.runId ?? basename(runDir),
    traceRecords: trace.records,
    costEvents: readCostEvents(runDir, costEventsFilename),
    runJson,
    traceHealth: {
      linesTotal: trace.linesTotal,
      unparsableLines: trace.unparsableLines,
      // stickyFlag.withTraceWriteFailure writes ONE OBJECT
      // (`{count, first_failed_at, last_failed_at, last_reason}`), not an array.
      // This used to gate on `Array.isArray` alone, so the flag recording "the
      // trace could not be written" was discarded by the very reducer that
      // exists to report it — `trace_health.write_failures` was structurally
      // always `[]`, and a run that lost trace lines to a full disk reduced to a
      // clean board. Found by S9 building the view that consumes the field.
      // Both shapes are accepted: the array form so an older run.json still
      // reads, the object form because that is what the writer produces.
      writeFailures: normalizeWriteFailures(runJson?.[STICKY_FLAG_KEY]),
    },
  }
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  return path
}

/**
 * Build the report for one run directory and write both copies.
 *
 * The durable record is the report VERBATIM — one shape, not two. A projection
 * would be a second schema to keep in step, and the report is already paths and
 * hashes rather than bodies, which is the property that keeps it small enough to
 * keep forever.
 *
 * `generatedAt` is both the report's stamp and the `now` its run-status
 * staleness is measured against. Passing a fixed value makes the output
 * byte-reproducible.
 */
export function generateRunReport({
  runDir, pipeline = [], generatedAt = null, stalenessMs, costEventsFilename = COST_EVENTS_FILENAME,
} = {}) {
  const inputs = collectRunInputs(runDir, { costEventsFilename })
  const report = buildRunReport({ ...inputs, pipeline, generatedAt, stalenessMs })

  const reportPath = writeJson(join(runDir, RUN_REPORT_FILENAME), report)
  const durablePath = inputs.mainRoot
    ? writeJson(durableRecordFor(inputs.mainRoot, inputs.skill, inputs.feature, inputs.runId), report)
    : null

  return { report, reportPath, durablePath }
}

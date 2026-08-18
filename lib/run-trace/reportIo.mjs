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
//
// WHETHER run.json ITSELF COULD BE READ is measured here for the same reason,
// and it is the fact the pairing above quietly assumed. The sticky flag's own
// header argues that a problem specific to trace.jsonl cannot eat the report —
// true, and irrelevant to a problem specific to run.json, which took BOTH the
// flag and the run's status with it. See readRunJson.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { describeJsonShape, describeReadFailure, parseJsonNamed } from '../json-io.mjs'
import { durableRecordFor } from './layout.mjs'
import { rebaseRunScopedTree } from './rebaseRunScopedPaths.mjs'
import { buildRunReport } from './report.mjs'
import { describeRunLayout } from './stampProvenance.mjs'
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

/**
 * `{ runJson, readFailure }` for `<runDir>/run.json`. Never throws.
 *
 * ABSENT and UNREADABLE are different facts and this function's whole job is to
 * keep them apart. It used to answer `null` to both, and to a parse failure, an
 * EACCES and an EISDIR besides — which fed `run.status` a missing
 * `finalized_at` and resolved it to `in_progress`, the one status that makes
 * checkCompleteness stand down and suppress EVERY violation type. A run whose
 * trace writer died and whose state file was then truncated therefore rendered
 * byte-identically to a run that never started, and the second reading is the
 * one an operator believes.
 *
 * ENOENT is absence: nothing was there, the run never wrote it, and null is the
 * honest answer. Everything else is a fact ABOUT THIS RUN — the file exists and
 * we could not use it — and it gets carried out as a read failure that
 * `run_state_unreadable` reports and `run.state_read_failure` records.
 *
 * A document that parses to a non-object (`[]`, `null`, `3`) is a read failure
 * too. It is not absence: something wrote those bytes, and no field can be read
 * out of them.
 */
function readStateJson(runDir, filename) {
  const path = join(runDir, filename)
  const failed = (reason) => ({ runJson: null, readFailure: { path, reason } })

  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    // ENOENT alone is absence. EACCES and EISDIR never reach a parser, so an
    // ENOENT-only guard cannot see them — which is how a permissions problem
    // used to render as a run that never started.
    if (error.code === 'ENOENT') return { runJson: null, readFailure: null }
    return failed(describeReadFailure(error))
  }

  let parsed
  try {
    // parseJsonNamed, not JSON.parse: it names the file, its byte count and
    // empty-vs-truncated, and this is the last frame that still knows the path.
    parsed = parseJsonNamed(text, path)
  } catch (error) {
    return failed(describeReadFailure(error))
  }

  // `typeof null === 'object'`, so null is named on its own rather than
  // reported as the object shape it is not. describeJsonShape, not a local
  // arrow: indexIo.mjs rejects a non-object durable record on the same rule and
  // two wordings for one finding is how the two views stop agreeing.
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? { runJson: parsed, readFailure: null }
    : failed(`${path} parsed but is not a JSON object (got ${describeJsonShape(parsed)})`)
}

const readRunJson = (runDir) => readStateJson(runDir, 'run.json')
const readTaskJson = (runDir) => readStateJson(runDir, 'task.json')
const unreadableFindingsSummary = (path, reason) => ({
  schema_version: 1,
  total: 0,
  consolidated_count: 0,
  attributed_count: 0,
  authoritative_input_status: 'unreadable',
  reconciliation_status: 'authoritative_input_unreadable',
  reconciliation_errors: [reason],
  units: [],
  evidence_paths: [path],
})
function readFindingsSummary(runDir) {
  const path = join(runDir, 'findings_summary.json')
  let raw
  try { raw = readFileSync(path, 'utf8') } catch (error) {
    return error.code === 'ENOENT' ? null : unreadableFindingsSummary(path, describeReadFailure(error))
  }
  try {
    const parsed = parseJsonNamed(raw, path)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : unreadableFindingsSummary(path, `${path} parsed but is not a JSON object (got ${describeJsonShape(parsed)})`)
  } catch (error) {
    return unreadableFindingsSummary(path, describeReadFailure(error))
  }
}

/**
 * Everything the reducer needs, plus where the run lives.
 *
 * An UNMANAGED directory — an `FQPO_RUN_DIR` override, an eval sandbox, a
 * pre-migration flat dir — yields null skill/feature/mainRoot rather than a
 * guess. It still gets a report; it just cannot claim a durable slot, because
 * inventing a feature name would file it under a run history it is not part of.
 * `unmanagedReason` carries WHY, for generateRunReport to pass on — see there.
 *
 * The path is RESOLVED here, because this is the layer that already reads the
 * disk and so already depends on where it is standing. `describeRunLayout` is a
 * cwd-free decomposition and refuses a relative path rather than reporting
 * `dirname('output')` === '.' as a main root — which durableRecordFor then
 * rejects as INVALID_LAYOUT_ROOT, naming the derived '.' rather than the path
 * that produced it. `runDir` comes back absolute because callers join onto it to
 * write, and the reason names the RESOLVED path for the same reason.
 */
export function collectRunInputs(rawRunDir, { costEventsFilename = COST_EVENTS_FILENAME } = {}) {
  const runDir = resolve(rawRunDir)
  const trace = readTraceFile(runDir)
  const { runJson, readFailure } = readRunJson(runDir)
  const { runJson: taskJson, readFailure: taskReadFailure } = readTaskJson(runDir)
  const findingsSummary = readFindingsSummary(runDir)
  const { managed, reason } = describeRunLayout(runDir)
  const runId = managed?.runId ?? basename(runDir)
  const rebase = (value) => rebaseRunScopedTree({ value, runDir, runId })

  return {
    runDir,
    // Null for a managed run. Not read by the reducer — buildRunReport
    // destructures the fields it wants — and deliberately not part of the report
    // either: it is a fact about THIS INVOCATION's write, not about the run, and
    // the report is the durable record verbatim.
    unmanagedReason: reason,
    // Null when run.json read fine OR was legitimately absent; `{path, reason}`
    // when it exists and could not be used. The reducer needs this SEPARATELY
    // from `runJson` being null, because those two nulls mean opposite things.
    runStateReadFailure: readFailure,
    skill: managed?.skill ?? null,
    feature: managed?.feature ?? null,
    mainRoot: managed?.mainRoot ?? null,
    runId,
    traceRecords: rebase(trace.records),
    costEvents: rebase(readCostEvents(runDir, costEventsFilename)),
    runJson,
    taskJson,
    findingsSummary: rebase(findingsSummary),
    taskStateReadFailure: taskReadFailure,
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

// The serialized text is produced ONCE and handed to both writes, so the two
// copies cannot differ and the byte count describes both. Serializing twice
// would be two chances to produce two strings from one object.
const serialize = (value) => `${JSON.stringify(value, null, 2)}\n`

function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text, 'utf8')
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
 * byte-reproducible; passing nothing stamps the real clock — see below.
 *
 * THE STAMP IS DEFAULTED HERE, AND THE CLOCK IS READ ONCE.
 *
 * `--generated-at` exists to PIN the clock, not to enable it, so before this
 * default a report written on the ordinary path carried no `generated_at` at all
 * — unstamped BY CONSTRUCTION, and every run_report.json on disk was. That made
 * the dashboard's `unknown_provenance` label true of every run and a
 * distinguisher of none, leaving the recompute-and-compare half of the provenance
 * check as the only part doing real work.
 *
 * This is the right layer for it and the only legal one: reportIo.mjs is the I/O
 * boundary, while `buildRunReport` is inside the purity gate and must stay
 * clock-free so the dashboard can reduce a LIVE directory on demand.
 * tracePurity.test.mjs fails the build on a clock read there.
 *
 * `||`, NOT A DEFAULT PARAMETER VALUE. Both runReportCli's pass
 * `options.generatedAt || null`, and `null` does not trigger a default
 * parameter — so a defaulted signature would have stamped nothing for the two
 * callers that actually write reports. "No usable value means stamp it now" is a
 * property of the boundary rather than of how carefully each caller was written.
 *
 * IT CHANGES `status`, NOT ONLY THE STAMP. classifyRunStatus answers `abandoned`
 * for a null `now` (the age of a quiet trace tail is unbounded, not zero), and
 * `abandoned` is gate-evaluable — so an unstamped report of a run that was live
 * seconds ago recorded `abandoned` and reported its open stages as violations.
 * With a real `now` that run reads `in_progress` and the gate stands down, which
 * is what the six-hour staleness window was built to do. A run quiet for longer
 * than the window still reads `abandoned`.
 *
 * NO RETRO-FILL. Reports already on disk stay unstamped. Stamping them with
 * today's clock would manufacture exactly the provenance evidence the dashboard's
 * check looks for, which is the failure this whole layer exists to prevent.
 *
 * THE RECORD'S SIZE IS RETURNED, NOT WRITTEN INTO IT. `recordBytes` is the byte
 * length of the text that was written — one number, because both copies are the
 * same string.
 *
 * It is not a report field, and that is a shape decision rather than plumbing.
 * The durable record IS the report verbatim (see above), so a size field inside
 * it would describe the file that contains it: writing the measurement makes the
 * file longer than the measurement says. The only way to make it true is to
 * serialize with a fixed-width placeholder and patch the bytes afterwards, which
 * is a second way to produce one file and exactly what `serialize` exists to
 * prevent. And it would be absent from every record already on disk — the same
 * no-retro-fill rule `generated_at` obeys — so the number would be missing
 * precisely on the historical runs whose growth is the interesting reading.
 *
 * So it is measured where the bytes are: HERE at the write, and again in
 * indexIo.mjs at the read, which is what gives every record already on disk a
 * number. REPORTED, NEVER GATED. BCIN-8194's record is 103,476 bytes against a
 * ~100 KB budget it is already over, so a ratchet would fail on day one and be
 * switched off the same day; observedIo.mjs's screenshot arithmetic is the
 * decision that rests on this number, and it needs the number, not a verdict.
 *
 * Set even when the durable record was SKIPPED. run_report.json was still
 * written, the two copies are verbatim, and the size the durable record would
 * have had is the answer to the budget question either way.
 *
 * A SKIPPED DURABLE RECORD IS REPORTED, NOT THROWN. `durableSkipped` carries the
 * sentence; `durablePath` stays null. It is not an error — an unmanaged directory
 * is a legitimate caller, and this is a write path that other headers in this file
 * argue should not start throwing. But it was previously not anything at all: no
 * caller read `durablePath`, so the durable tier — the copy that exists to outlive
 * `output/` being cleaned and a worktree being deleted — could be skipped for
 * every run of a feature with nothing recording it anywhere. The relative-path bug
 * would have re-entered by that route, as a run history quietly missing rather
 * than a crash. Reporting it is the whole fix; the two CLIs print it to stderr and
 * leave their exit codes alone.
 */
export function generateRunReport({
  runDir, pipeline = [], generatedAt = null, stalenessMs, costEventsFilename = COST_EVENTS_FILENAME,
} = {}) {
  const inputs = collectRunInputs(runDir, { costEventsFilename })
  // One read, threaded to both copies: the stamp and the staleness `now` are the
  // same instant by contract, and two reads would let the durable twin be dated
  // a millisecond after the report it is supposed to be verbatim.
  const stampedAt = generatedAt || new Date().toISOString()
  const report = buildRunReport({ ...inputs, pipeline, generatedAt: stampedAt, stalenessMs })

  // `inputs.runDir`, not the `runDir` parameter: the report is written to the
  // same resolved directory the inputs were read from. Joining onto the raw
  // parameter would still land in the right place via cwd, but it would return
  // a relative reportPath to a caller that has no reason to know which cwd it
  // was relative to.
  const text = serialize(report)
  const reportPath = writeText(join(inputs.runDir, RUN_REPORT_FILENAME), text)
  const durablePath = inputs.mainRoot
    ? writeText(durableRecordFor(inputs.mainRoot, inputs.skill, inputs.feature, inputs.runId), text)
    : null

  // Exactly one of `durablePath` and `durableSkipped` is set, always, which is
  // what lets a caller triage on either one. `durableSkipped` is a SENTENCE, not
  // a flag: the three ways a directory can fail to be managed need three
  // different responses, and only the reason distinguishes them.
  return {
    report,
    reportPath,
    durablePath,
    durableSkipped: durablePath ? null : inputs.unmanagedReason,
    recordBytes: Buffer.byteLength(text),
  }
}

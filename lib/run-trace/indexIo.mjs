// The I/O boundary under crossRunIndex.mjs: walk the run tree, join each run to
// its durable record, hand the pure builder plain rows.
//
// Deliberately SYNCHRONOUS, like runRegistry.mjs and reportIo.mjs and for the
// same reason: one implementation of the layout rules, called from the CLI and
// from node, rather than two that drift.
//
// TWO SOURCES, EACH THE AUTHORITY ON ITS OWN HALF.
//
//   run tree        what exists RIGHT NOW, enumerated by directory listing and
//                   never through `latest` — that pointer is written only on
//                   finalize, so following it would hide every mid-flight and
//                   abandoned run. Three run dirs carried `finalized_at: null`
//                   for months without anything ever saying so; making those
//                   visible is the point.
//   durable record  the REDUCED facts — gate verdict, metrics — because each
//                   skill's own pipeline produced them with its own phase list.
//                   Re-reducing here would need a cross-skill pipeline registry
//                   this module has no business owning.
//
// STATUS IS DERIVED LIVE rather than read off the record. A record written last
// week still says what the run's status was last week, and a stale `in_progress`
// on a dead run is precisely the lie the run-status predicates exist to stop.
//
// A run whose DIRECTORY has been pruned is absent from the index even if its
// durable record survives. That is deliberate: the index reports what is on
// disk; the durable tier feeds the workbook, which is where a removed run's
// numbers continue to live.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describeJsonShape, describeReadFailure, parseJsonNamed } from '../json-io.mjs'
import { provenanceFingerprint } from './digest.mjs'
import { durableRecordFor } from './layout.mjs'
import { readCostEvents, readTraceFile } from './reportIo.mjs'
import { listRuns } from './runRegistry.mjs'
import { classifyRunStatus, latestActivityTs } from './status.mjs'
import { createDefaultRunSourceRegistry } from './runSources.mjs'

const NO_DURABLE_RECORD = 'no durable record under <main-root>/runs/; run the skill\'s runReportCli to produce one'
const UNREADABLE_DURABLE_RECORD = 'durable record exists but could not be read, so its numbers are not trusted'

const orNull = (value) => (value === undefined ? null : value)

// `{ names, error }`. ENOENT is a real answer — "there is no such directory" —
// and yields an empty list with no error. Anything else (EACCES, ENOTDIR,
// EMFILE) is the walk being BLINDED, and blindness reported as emptiness is the
// precise failure this plan exists to remove: `chmod 000 output/` used to print
// "no run directory matched", i.e. a clean board because the tool could not
// look.
function listDirs(path) {
  try {
    return {
      names: readdirSync(path, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort(),
      error: null,
    }
  } catch (error) {
    return { names: [], error: error.code === 'ENOENT' ? null : `${path}: ${error.code ?? error.message}` }
  }
}

// Same rule one level down. ENOENT here is the common, uninteresting case —
// output/ holds 26 skill directories and most have no runs/ layout at all — but
// an EACCES on a feature directory drops a whole feature's history with nothing
// said, which is worse than any absence the index reports on.
function hasRunsDir(path) {
  const runsRoot = join(path, 'runs')
  try {
    return { has: statSync(runsRoot).isDirectory(), error: null }
  } catch (error) {
    return { has: false, error: error.code === 'ENOENT' ? null : `${runsRoot}: ${error.code ?? error.message}` }
  }
}

// `{ record }` when a record was read, `{ reason }` when it was not. Two shapes
// rather than a bare null, because "never generated" and "generated but
// corrupt" are different findings and only one of them is fixed by running the
// report CLI.
//
// Which makes ONLY ENOENT absence. A `chmod 000` record used to take the outer
// catch and report NO_DURABLE_RECORD — "no durable record ... run the skill's
// runReportCli" — for a file sitting right there, sending the operator to
// regenerate what they cannot read. That is the rule three lines above this
// function, broken by the code under it, and the same defect 0.15.70.0 removed
// from reportIo's run.json read.
//
// The REASON travels, for the reason it travels everywhere else in this layer:
// `index_reason` is the only thing on the L0 board separating "nobody has
// reduced this run yet" from "somebody could not read the reduction", and a
// truncated write, a hand-edited array and a permissions problem have three
// different next actions. parseJsonNamed names the path, the byte count and
// empty-vs-truncated; describeReadFailure keeps the informative half of that
// error and of a bare fs one.
// THE SIZE TRAVELS TOO, and this is the only place it can be measured for a
// record already on disk. The durable record IS the run report verbatim, so the
// report cannot carry its own size — the field would describe the file
// containing it, and writing the number changes the number (reportIo.mjs states
// the full argument). Measured here, every record ever written gets one, with no
// retro-fill of anything.
//
// It costs nothing: the whole file is already in `raw` for the parse.
//
// `bytes: null` on every failure path, never 0. A record nobody could read has
// an UNKNOWN size; 0 is a claim about a file that exists and is empty. Same rule
// as artifactLedger.mjs's merge, which is built on exactly that distinction.
function readDurable(mainRoot, skill, feature, runId) {
  const path = durableRecordFor(mainRoot, skill, feature, runId)
  const unreadable = (reason) => ({ record: null, bytes: null, reason: `${UNREADABLE_DURABLE_RECORD}: ${reason}` })

  let raw
  try {
    raw = readFileSync(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return { record: null, bytes: null, reason: NO_DURABLE_RECORD }
    return unreadable(describeReadFailure(error))
  }

  let parsed
  try {
    parsed = parseJsonNamed(raw, path)
  } catch (error) {
    return unreadable(describeReadFailure(error))
  }

  // Not absence: something wrote those bytes, and no gate verdict or metric can
  // be read out of them.
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    // BYTES, not `raw.length`: the budget is stated in bytes, and the two part
    // company on the first non-ASCII character a feature name or a path carries.
    ? { record: parsed, bytes: Buffer.byteLength(raw), reason: null }
    : unreadable(`${path} parsed but is not a JSON object (got ${describeJsonShape(parsed)})`)
}

// The two skills name the same builders' output differently —
// qa-plan-orchestrator's `cost_events.jsonl`, qa-browser-test's `events.jsonl`.
// reportIo.mjs deliberately refuses to guess between them for the GATE, because
// reading the other skill's name there would report a run as never having
// started. The activity TAIL is the opposite case: it only ever moves the
// last-seen timestamp FORWARD, so reading both is strictly more truthful than
// reading one and calling a live qa-browser-test run abandoned.
const COST_CHANNELS = Object.freeze(['cost_events.jsonl', 'events.jsonl'])

// Read for the activity tail ONLY. A quiet directory is the normal state of a
// healthy run — the median run is ~1.6 h and pauses at every SPAWN_MANIFEST —
// so `started_at` alone would call a paused run abandoned.
function liveStatus(entry, now) {
  const lastActivityAt = latestActivityTs([
    readTraceFile(entry.runDir).records,
    ...COST_CHANNELS.map((filename) => readCostEvents(entry.runDir, filename)),
  ])
  return {
    status: classifyRunStatus({
      finalizedAt: entry.finalizedAt,
      lastActivityAt,
      startedAt: entry.startedAt,
      now,
      // `finalizedAt` and `startedAt` above BOTH come out of run.json, so a
      // present-but-unreadable one makes them null for want of a reading and
      // the run classifies `in_progress` — the same blindness the report-side
      // gate had, on the board an operator scans first. `unknown` here and
      // `unknown` in the report keep the two views agreeing about one run.
      stateUnreadable: entry.hasRunJson === true && entry.runJsonReadable === false,
    }),
    lastActivityAt,
  }
}

// `runRegistry.listRuns` already separated "absent" from "present but
// unreadable" (`hasRunJson` / `runJsonReadable`); this used to discard both and
// re-read the file into a single null. The distinction is load-bearing: an
// ABSENT run.json means a pre-S0 run that genuinely recorded no version, while
// an UNREADABLE one may be fully stamped and eligible. Reporting the second as
// the first made the tool state something false.
function readRunJson(runDir) {
  const path = join(runDir, 'run.json')
  try {
    const parsed = parseJsonNamed(readFileSync(path, 'utf8'), path)
    return { data: parsed && typeof parsed === 'object' ? parsed : null, readable: true, readFailure: null }
  } catch (error) {
    // The REASON, not just the fact. `unreadable_provenance` with nothing
    // behind it cannot tell a chmod from a truncated write, and those have
    // different fixes. parseJsonNamed names the path, the byte count and
    // empty-vs-truncated; describeReadFailure keeps the informative half.
    return {
      data: null,
      readable: error.code === 'ENOENT',
      readFailure: error.code === 'ENOENT' ? null : describeReadFailure(error),
    }
  }
}

function indexRowFor({ mainRoot, skill, feature, entry, now }) {
  const { data: runJson, readable: provenanceReadable, readFailure } = readRunJson(entry.runDir)
  const { record, bytes: durableBytes, reason } = readDurable(mainRoot, skill, feature, entry.runId)
  const { status, lastActivityAt } = liveStatus(entry, now)
  const durableProvenance = record?.run?.provenance ?? {}

  return {
    skill,
    feature,
    run_id: entry.runId,
    run_dir: entry.runDir,
    run_key: orNull(entry.runKey),
    status,
    started_at: orNull(entry.startedAt),
    finalized_at: orNull(entry.finalizedAt),
    last_activity_at: orNull(lastActivityAt),
    // Provenance comes from run.json, which every run directory has, so the
    // eligibility question stays answerable for a run no report has reduced.
    // `provenance_readable: false` says the nulls below mean "could not look",
    // not "nothing was written" — eligibility.mjs turns that into a DIFFERENT
    // verdict with a different remediation.
    provenance_readable: provenanceReadable,
    // WHY it could not be read. `provenance_readable: false` on its own reaches
    // the operator as `unreadable_provenance` and stops there — a chmod and a
    // truncated write render identically, and only one of them is fixed by a
    // chmod.
    provenance_read_failure: orNull(readFailure),
    version: orNull(runJson?.version_at_start),
    version_drifted: (runJson?.version_drifted ?? durableProvenance.version_drifted) === true,
    fingerprint: provenanceFingerprint({
      version: runJson?.version_at_start,
      gitSha: runJson?.git_sha,
      flags: runJson?.flags,
    }),
    feature_type: orNull(runJson?.feature_type ?? durableProvenance.feature_type ?? null),
    // The reduced half. Absent together, always: a run with no record has no
    // gate verdict AND no metrics, and reporting one without the other would
    // read as a run that passed nothing rather than one nothing judged.
    indexed: record !== null,
    index_reason: reason,
    // The measured size of the durable record, against the ~100 KB budget the
    // layer has only ever stated in prose. Reported, never gated: BCIN-8194's is
    // already 103,476 bytes, so a ratchet would fail on its first run.
    durable_bytes: durableBytes,
    gate_verdict: orNull(record?.completeness?.verdict ?? null),
    gate_violations: Array.isArray(record?.completeness?.violations) ? record.completeness.violations.length : null,
    metrics: record?.metrics && typeof record.metrics === 'object' ? record.metrics : null,
  }
}

/**
 * I/O: `{ rows, walkErrors }` for every run directory under `mainRoot`.
 *
 * `walkErrors` is why this returns a pair rather than a bare array. A directory
 * the walk could not read yields no rows, and no rows is indistinguishable from
 * an empty tree — so the caller has to be TOLD, or it reports a clean board
 * because it could not look. That is the failure this plan exists to remove, and
 * a tool that reproduces it inside itself is worthless.
 *
 * Every skill is walked by default. Naming them would mean editing this module
 * whenever a third skill adopted the layer, and the failure would be quiet — an
 * index missing a whole skill still renders.
 *
 * `now` is a parameter, not a clock read: run status is measured against it, and
 * an index that read the clock itself could not be reproduced. The CLI is the
 * edge that supplies the real clock.
 */
export function collectManagedIndexRows({ mainRoot, skill = null, feature = null, now = null } = {}) {
  const outputRoot = join(mainRoot, 'output')
  const walkErrors = []

  const dirsOf = (path, override) => {
    if (override) return [override]
    const { names, error } = listDirs(path)
    if (error) walkErrors.push(error)
    return names
  }

  const rows = dirsOf(outputRoot, skill).flatMap((skillName) => {
    const skillRoot = join(outputRoot, skillName)

    return dirsOf(skillRoot, feature)
      .filter((featureName) => {
        const { has, error } = hasRunsDir(join(skillRoot, featureName))
        if (error) walkErrors.push(error)
        return has
      })
      .flatMap((featureName) => {
        const runsRoot = join(skillRoot, featureName, 'runs')
        // listRuns reports its own blindness now, so the duplicate `listDirs`
        // probe that used to stand in front of it is gone. Without either,
        // `chmod 000` on a runs/ directory produced "NO_RUNS_FOUND" and exit 3:
        // the blinded walk reading as an empty tree, one level below where the
        // skill/feature probes catch it.
        const { runs, error } = listRuns({ runsRoot })
        if (error) walkErrors.push(error)

        return runs.map((entry) => indexRowFor({ mainRoot, skill: skillName, feature: featureName, entry, now }))
      })
  })

  return { rows, walkErrors }
}

export function collectIndexRows(options = {}) {
  const sources = createDefaultRunSourceRegistry({ collectManagedRows: collectManagedIndexRows })
  const { entries, errors, walkErrors } = sources.list(options)
  return { rows: entries.map(entry => entry.indexRow), walkErrors, sourceErrors: errors }
}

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
import { provenanceFingerprint } from './digest.mjs'
import { durableRecordFor } from './layout.mjs'
import { readCostEvents, readTraceFile } from './reportIo.mjs'
import { listRuns } from './runRegistry.mjs'
import { classifyRunStatus, latestActivityTs } from './status.mjs'

const NO_DURABLE_RECORD = 'no durable record under <main-root>/runs/; run the skill\'s runReportCli to produce one'
const UNREADABLE_DURABLE_RECORD = 'durable record exists but could not be parsed, so its numbers are not trusted'

const orNull = (value) => (value === undefined ? null : value)

function listDirs(path) {
  try {
    return readdirSync(path, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

function hasRunsDir(path) {
  try {
    return statSync(join(path, 'runs')).isDirectory()
  } catch {
    return false
  }
}

// `{ record }` when a record was read, `{ reason }` when it was not. Two shapes
// rather than a bare null, because "never generated" and "generated but
// corrupt" are different findings and only one of them is fixed by running the
// report CLI.
function readDurable(mainRoot, skill, feature, runId) {
  let raw
  try {
    raw = readFileSync(durableRecordFor(mainRoot, skill, feature, runId), 'utf8')
  } catch {
    return { record: null, reason: NO_DURABLE_RECORD }
  }
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? { record: parsed, reason: null }
      : { record: null, reason: UNREADABLE_DURABLE_RECORD }
  } catch {
    return { record: null, reason: UNREADABLE_DURABLE_RECORD }
  }
}

// Read for the activity tail ONLY. A quiet directory is the normal state of a
// healthy run — the median run is ~1.6 h and pauses at every SPAWN_MANIFEST —
// so `started_at` alone would call a paused run abandoned.
function liveStatus(entry, now) {
  const lastActivityAt = latestActivityTs([readTraceFile(entry.runDir).records, readCostEvents(entry.runDir)])
  return {
    status: classifyRunStatus({
      finalizedAt: entry.finalizedAt,
      lastActivityAt,
      startedAt: entry.startedAt,
      now,
    }),
    lastActivityAt,
  }
}

function readRunJson(runDir) {
  try {
    const parsed = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function indexRowFor({ mainRoot, skill, feature, entry, now }) {
  const runJson = readRunJson(entry.runDir)
  const { record, reason } = readDurable(mainRoot, skill, feature, entry.runId)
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
    gate_verdict: orNull(record?.completeness?.verdict ?? null),
    gate_violations: Array.isArray(record?.completeness?.violations) ? record.completeness.violations.length : null,
    metrics: record?.metrics && typeof record.metrics === 'object' ? record.metrics : null,
  }
}

/**
 * I/O: one row per run directory under `mainRoot`, ready for buildCrossRunIndex.
 *
 * Every skill is walked by default. Naming them would mean editing this module
 * whenever a third skill adopted the layer, and the failure would be quiet — an
 * index missing a whole skill still renders.
 *
 * `now` is a required-in-practice parameter, not a clock read: run status is
 * measured against it, and an index that read the clock itself could not be
 * reproduced.
 */
export function collectIndexRows({ mainRoot, skill = null, feature = null, now = null } = {}) {
  const outputRoot = join(mainRoot, 'output')
  const skills = skill ? [skill] : listDirs(outputRoot)

  return skills.flatMap((skillName) => {
    const skillRoot = join(outputRoot, skillName)
    const features = feature ? [feature] : listDirs(skillRoot)

    return features
      .filter((featureName) => hasRunsDir(join(skillRoot, featureName)))
      .flatMap((featureName) => listRuns({ runsRoot: join(skillRoot, featureName, 'runs') })
        .map((entry) => indexRowFor({ mainRoot, skill: skillName, feature: featureName, entry, now })))
  })
}

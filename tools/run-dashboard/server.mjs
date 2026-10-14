#!/usr/bin/env node
// The run-trace dashboard — a thin viewer with ONE write surface. Localhost
// operator tool.
//
// It computes nothing. S6 reduced each run's trace into run_report.json, S7
// reduced the run tree into the cross-run index, and S9's view model decided
// what a row says; this file is the I/O edge that hands those three their
// inputs and serializes their output, plus a filesystem walk the pure reducer
// is not allowed to do for itself. The pattern is
// skills/fix-tracker/scripts/server.mjs, kept deliberately close to it.
//
// THE WRITE SURFACE IS BOUNDED, AND THE BOUND IS STRUCTURAL.
//
//   * `POST /api/annotate` is the ONLY mutating route. It is declared in one
//     constant, WRITE_SURFACE, and every other mutating method on every other
//     path is refused with 405 at the top of the handler. A test greps this
//     file, so a second write route fails the build.
//   * Annotations are written OUTSIDE every run directory, under
//     `output/.annotations/`. The completeness gate reads a run directory, the
//     report's staleness is measured from its mtimes, and the artifact panel
//     now walks it and counts what it finds — a viewer that wrote into the
//     thing it observes would change all three answers by being used.
//   * A stale or absent run_report.json is rebuilt IN MEMORY through
//     buildRunReport, never through the writing variant — a viewer that
//     rewrites the thing it is viewing is not a viewer. The response says
//     which of the two you are looking at.
//   * There is still no control plane: nothing here re-runs a phase, edits run
//     state or approves a gate. An annotation records what an operator
//     OBSERVED; it does not act on the run.
//
// `/api/artifact` is the only route that reads arbitrary bytes, and it is
// CONFINED: the run directory is derived from safe segments, the file is opened
// with no-follow, the opened descriptor is verified under the canonical run
// root, and anything landing outside is 403 — not 404, which would read as
// "no such file" and hide the attempt.
//
// IT SERVES RAW BYTES, INCLUDING CREDENTIAL-BEARING ONES. This is a deliberate
// product decision (design doc §3.2), not an oversight: the route used to scan
// textual bytes for persisted secrets and refuse them with 403
// SENSITIVE_ARTIFACT, which also made `coverage_spine.json` unreadable through
// the viewer. This is a localhost-only operator tool; the scan is gone, and
// what remains is confinement, the size cap, `nosniff` and `no-store` — never
// a redaction, and never described as one. A browser extension, local process,
// screenshot, or screen share can observe whatever this route serves.
import { createServer } from 'node:http'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { basename, join, resolve, sep } from 'node:path'
import { buildCrossRunIndex } from '../../lib/run-trace/crossRunIndex.mjs'
import { collectIndexRows } from '../../lib/run-trace/indexIo.mjs'
import { buildL0, buildFeatureTimeline, buildFeatureAggregate, buildRunDetail } from '../../lib/run-trace/dashboard/viewModel.mjs'
import { readLiveProgress } from '../../skills/qa-browser-test/scripts/lib/execution-control/liveProgressRepository.mjs'
import { buildRunReport } from '../../lib/run-trace/report.mjs'
import { collectRunInputs, RUN_REPORT_FILENAME } from '../../lib/run-trace/reportIo.mjs'
import { rebaseRunScopedTree } from '../../lib/run-trace/rebaseRunScopedPaths.mjs'
import { isSafeSegment } from '../../lib/run-trace/layout.mjs'
import { createDefaultRunSourceRegistry } from '../../lib/run-trace/runSources.mjs'
import { buildAnnotation, annotationsByTarget, annotationTotals } from '../../lib/run-trace/annotations.mjs'
import { buildAnnotationDigest } from '../../lib/run-trace/dashboard/annotationDigest.mjs'
import { reportProvenance } from '../../lib/run-trace/dashboard/reportProvenance.mjs'
import { appendAnnotation, readAnnotations, listAnnotationSets, newAnnotationId, annotationsRootFor } from '../../lib/run-trace/annotationsIo.mjs'
import { resolveMainRepoRoot } from '../../lib/run-trace/paths.mjs'
import { isMainModule } from '../../lib/isMainModule.mjs'
import { scanRunDir } from './runDirScan.mjs'
import { skillProfile } from './skillRegistry.mjs'
import { resolveExecutionContract, resolveExecutionEvidence } from '../../lib/run-trace/executionContract.mjs'
import { renderMarkdown } from './markdownRenderer.mjs'
import { decorateArtifactOpenPaths } from './artifactOpenPath.mjs'
import { readConfinedArtifact } from './confinedArtifactRead.mjs'
import {
  DASHBOARD_ASSET_MANIFEST,
  DASHBOARD_REVISION_HEADER,
  snapshotDashboardAssets,
} from './dashboardAssets.mjs'

const DEFAULT_PORT = 4317
const RUN_SOURCES = createDefaultRunSourceRegistry()

// Named so the write-surface test can tell "the refusal list" from "a route".
// The list is the only place any of these strings may appear in this file.
const MUTATING_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH'])

// THE WHOLE WRITE SURFACE, and it is one entry long. Every mutating request is
// refused with 405 unless it is exactly this method and this path, so adding a
// second write route means editing this constant — which the test reads.
//
// No PUT and no DELETE, on purpose: the store is append-only, so a correction
// is a new record with the same annotation_id and a removal is a new record
// marking it retracted. A DELETE verb would need a compaction story for a file
// whose value is that it keeps every version.
const WRITE_SURFACE = Object.freeze({ method: 'POST', path: '/api/annotate' })

const isWriteSurface = (req, path) => req.method === WRITE_SURFACE.method && path === WRITE_SURFACE.path

const USAGE = `Usage: server.mjs [options]

  --port <n>          Port to listen on (default ${DEFAULT_PORT}; 0 picks a free one)
  --main-root <dir>   Override the resolved main repo root
  --floor <version>   Eligibility floor passed to the cross-run index
`

export function parseArgs(argv = []) {
  const options = { port: DEFAULT_PORT, mainRoot: '', floor: '' }
  const VALUE_FLAGS = { '--port': 'port', '--main-root': 'mainRoot', '--floor': 'floor' }

  for (let index = 0; index < argv.length; index += 1) {
    const key = VALUE_FLAGS[argv[index]]
    if (!key) return { error: `Unknown option: ${argv[index]}` }
    // Same rule as runTrace.mjs: a value-taking flag must not eat the next
    // flag, or `--port --floor` listens on a port named '--floor'.
    const value = argv[++index]
    if (value === undefined || value.startsWith('--')) {
      return { error: `${argv[index - 1]} needs a value (got ${value === undefined ? 'end of arguments' : value})` }
    }
    options[key] = key === 'port' ? Number(value) : value
  }

  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    return { error: `--port must be an integer 0-65535 (got ${options.port})` }
  }
  return options
}

// --- responses -------------------------------------------------------------

function sendJson(res, status, body, headers = {}) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  })
  res.end(payload)
}

const sendError = (res, status, code, detail) => sendJson(res, status, { error: code, detail })

// --- the reducers, given their inputs --------------------------------------

// `now` is a query parameter so the answer is REPRODUCIBLE: run status is
// measured against it, and a page that read the clock itself could not be
// diffed against `runTrace.mjs index --now <same>`. Absent, the edge supplies
// the real clock, exactly as the CLI does.
function indexOf({ mainRoot, floor, now, skill = null, feature = null }) {
  const { rows, walkErrors, sourceErrors } = collectIndexRows({ mainRoot, skill, feature, now: now || new Date().toISOString() })
  return { index: buildCrossRunIndex(rows, { floor }), walkErrors, sourceErrors }
}

// Which of four things you are looking at — and, when it is the committed
// report, whether that report was produced by the trace it sits beside.
//
// The committed report is served as-is when it is at least as new as the trace.
// When it is absent or older, the reducer runs over the live directory instead —
// the property tracePurity.test.mjs exists to guarantee — and the response says
// so, because "these are yesterday's numbers" and "these were computed just now"
// are different claims about the same screen.
//
// THE MTIME COMPARISON IS NOT A PROVENANCE CHECK, and treating it as one was the
// defect. It answers "was this file touched after the trace"; a hand-written,
// copied or partially-migrated report passes it trivially. So every committed
// report is now ALSO reduced from its own directory and compared — one reduction
// per L2 load, the cost the artifact walk already established as acceptable —
// and the answer rides on the response as `provenance`. `provenance` is null on
// the recompute branches: there the served numbers ARE the reduction, so there is
// no second claim to check.
function withLiveRelocationLineage(committed, recomputed) {
  const recomputedArtifacts = Array.isArray(recomputed?.artifacts) ? recomputed.artifacts : []
  const recomputedByPath = new Map(recomputedArtifacts.filter((row) => row?.path).map((row) => [row.path, row]))
  const relocationRows = new Map(recomputedArtifacts
    .filter((row) => row?.path && row.relocated_to)
    .map((row) => [row.path, row]))
  const committedArtifacts = Array.isArray(committed?.artifacts) ? committed.artifacts : []
  const committedRelocations = committedArtifacts.filter((row) => row?.path && row.relocated_to)
  if (relocationRows.size === 0 && committedRelocations.length === 0) return committed
  const committedPaths = new Set(committedArtifacts.map((row) => row?.path).filter(Boolean))
  const artifactRows = committedArtifacts.map((row) => {
    const current = relocationRows.get(row?.path)
      ?? (row?.relocated_to ? recomputedByPath.get(row.path) : null)
    return current ? {
      ...row,
      present: current.present,
      state_key: current.state_key ?? row.state_key ?? null,
      relocated_to: current.relocated_to,
      relocation_present: current.relocation_present === true,
      missing: current.missing === true,
    } : row
  })
  const restoredRows = [...relocationRows.values()].filter((row) => !committedPaths.has(row.path))
  const recomputedStages = new Map((Array.isArray(recomputed?.stages) ? recomputed.stages : [])
    .map((stage) => [stage.stage, stage]))
  const stages = (Array.isArray(committed?.stages) ? committed.stages : []).map((stage) => {
    const live = recomputedStages.get(stage?.stage)
    if (!live) return stage
    const attempts = new Map((Array.isArray(live.attempts) ? live.attempts : [])
      .map((attempt) => [attempt.attempt, attempt]))
    return {
      ...stage,
      attempts: (Array.isArray(stage.attempts) ? stage.attempts : []).map((attempt) => ({
        ...attempt,
        artifacts: attempts.get(attempt.attempt)?.artifacts ?? attempt.artifacts,
      })),
    }
  })
  return {
    ...committed,
    artifacts: [...artifactRows, ...restoredRows],
    stages,
    metrics: {
      ...(committed?.metrics ?? {}),
      artifacts_missing: recomputed?.metrics?.artifacts_missing ?? committed?.metrics?.artifacts_missing,
    },
    completeness: recomputed?.completeness ?? committed?.completeness,
  }
}

function reportFor({ mainRoot, skill, feature, runId }) {
  const source = RUN_SOURCES.resolve({ mainRoot }, { skill, feature, runId })
  if (!source) return null
  const runDir = source.runDir

  const reportPath = join(runDir, RUN_REPORT_FILENAME)
  const onDisk = existsSync(reportPath)
  const staleness = onDisk ? stalenessOf(runDir, reportPath) : 'absent'

  if (onDisk && staleness !== 'stale') {
    let committed = null
    // The try wraps the PARSE and nothing else, deliberately. Widening it to
    // cover the recompute below would report a failed reduction as
    // `recomputed_unparsable_report` — a claim about the committed file, which
    // parsed fine — and then re-run the same failing reduction inside the catch.
    try {
      committed = JSON.parse(readFileSync(reportPath, 'utf8'))
    } catch {
      // A corrupt report is not an absent one. Fall through and recompute, but
      // say which happened rather than silently serving different numbers.
      return { ...computed(runDir, skill), source: 'recomputed_unparsable_report', provenance: null, run_dir: runDir, run_source: source }
    }
    // A copied run_report.json still names the clone. Rebase in memory so
    // provenance and disk-scan merge use the opened run dir; do not rewrite
    // the file. collectRunInputs already rebases the recompute twin.
    committed = rebaseRunScopedTree({ value: committed, runDir, runId: basename(runDir) })
    const { report: recomputed } = computed(runDir, skill)
    const provenance = reportProvenance({ committed, recomputed })
    return {
      // Preserve the committed reduction, but repair additive relocation
      // lineage from the same immutable trace used for provenance comparison.
      // Older reducers dropped relocated_to while later false restatements
      // stayed fresh on disk; serving that stale field creates false missing
      // rows even when the committed completeness verdict correctly passed.
      report: withLiveRelocationLineage(committed, recomputed),
      source: onDiskSource(staleness, provenance),
      // `differences` already carries both numbers per field, labelled which is
      // which. Shipping the whole recomputed report beside it would double the
      // L2 payload to say the same thing.
      provenance,
      run_dir: runDir,
      run_source: source,
    }
  }
  return {
    ...computed(runDir, skill),
    source: onDisk ? 'recomputed_stale' : 'recomputed_absent',
    provenance: null,
    run_dir: runDir,
    run_source: source,
  }
}

// The badge is driven by ONE field, so the page cannot render a cyan "committed
// report" beside a caveat living somewhere else. Precedence, strongest claim
// first:
//
//   1. UNSTAMPED — origin cannot be established from the file. That outranks any
//      comparison of its contents, including one that happens to agree, which a
//      copy of a sibling run's report can. Since 0.15.75.0 the writers stamp by
//      DEFAULT, so this no longer fires on everything: it now means "written
//      before that, or not written by generateRunReport at all". Reports already
//      on disk were deliberately not retro-filled.
//   2. DISAGREES with its own trace. The numbers are real and served, but they
//      are not the ones this directory reduces to.
//   3. Staleness could not be measured (`on_disk_staleness_unknown`) — blindness,
//      reported as blindness rather than as freshness.
//
// A DECLINED comparison (`comparable: false`, `agrees: null`) deliberately does
// NOT get a source value of its own, and this is the one place the badge is
// weaker than the page: it falls through to `on_disk`. Adding an eighth `source`
// would be a breaking change to a set consumers branch on exhaustively, per
// REPORT_SCHEMA_VERSION's rule. `provenanceBanner` is what surfaces it instead —
// see its header for why silence there was hiding a crashed run's violations.
function onDiskSource(staleness, provenance) {
  if (!provenance.stamped) return 'unknown_provenance'
  if (provenance.comparable && !provenance.agrees) return 'on_disk_disagrees_with_trace'
  return staleness === 'fresh' ? 'on_disk' : 'on_disk_staleness_unknown'
}

function computed(runDir, skill) {
  // `costEvents` comes from the registry beside the pipeline, not from the lib
  // default. The default is qa-plan-orchestrator's filename, so a
  // qa-browser-test run recomputed with it finds no cost channel at all and
  // reports all 13 reserved phases `not_run` — a healthy run rendered as one
  // that never started. skillRegistry.mjs says why the gate registers the name
  // rather than trying both.
  const profile = skillProfile(skill)
  const { costEvents } = profile
  const inputs = collectRunInputs(runDir, { costEventsFilename: costEvents })
  const pipeline = profile.pipelineForRun ? profile.pipelineForRun(inputs.runJson) : profile.pipeline
  return {
    report: buildRunReport({ ...inputs, pipeline, generatedAt: new Date().toISOString() }),
    // Without a pipeline there is no RESERVED row set, so a phase that never
    // ran cannot be distinguished from a phase that does not exist — L2 would
    // show only what ran and look complete. Said out loud rather than rendered
    // as a short, tidy ledger.
    notice: pipeline.length === 0
      ? `no pipeline is registered for skill ${JSON.stringify(skill)} in tools/run-dashboard/skillRegistry.mjs, `
        + 'so this recomputed report lists only the stages that left a trace — a phase that never ran is absent '
        + 'rather than shown as not_run'
      : null,
  }
}

// Every input the reducer reads. A task/run state write after the report can
// change provisional markers, diagnostics, advisories, flags, status, or the
// effective phase without appending a trace line, so trace-only freshness can
// serve an explanatory payload that is known stale.
const REPORT_INPUT_FILES = ['trace.jsonl', 'cost_events.jsonl', 'events.jsonl', 'run.json', 'task.json', 'findings_summary.json']

// `null` for "could not look", 0 for "not there". Collapsing them to 0 made a
// stat failure — a dangling symlink, an EIO — read as "this file is older than
// the report", so a stale report was served labelled `on_disk` / "committed
// report". Blindness reported as freshness is the failure this tool exists to
// remove, and reproducing it inside the tool would be worthless.
const mtime = (path) => {
  try { return statSync(path).mtimeMs } catch (error) { return error.code === 'ENOENT' ? 0 : null }
}

/** `'fresh' | 'stale' | 'unknown'` — never a bare boolean, because they are three answers. */
function stalenessOf(runDir, reportPath) {
  const stamped = mtime(reportPath)
  if (stamped === null) return 'unknown'

  const times = REPORT_INPUT_FILES.map((name) => mtime(join(runDir, name)))
  if (times.some((value) => value === null)) return 'unknown'
  return times.some((value) => value > stamped) ? 'stale' : 'fresh'
}

// --- routes ----------------------------------------------------------------

// The whole annotation store, reduced. The walk happens HERE, at the edge, and
// is handed to the pure digest as data — the same division buildRunDetail uses
// for the run-directory scan.
const digestOf = (mainRoot) => buildAnnotationDigest(listAnnotationSets(mainRoot))

function routeIndex(res, { mainRoot, floor, query }) {
  const { index, walkErrors, sourceErrors } = indexOf({ mainRoot, floor, now: query.get('now') })
  // The tags ride along on the index the page already fetches. A second request
  // would be one the page could forget to make, and a board that silently lost
  // its annotation tags looks exactly like a board with no annotations.
  const digest = digestOf(mainRoot)
  const annotations = { countsByRun: digest.counts_by_run, countsByFeature: digest.counts_by_feature }

  // The raw index is returned BESIDE the view so `/api/index` can be diffed
  // against `runTrace.mjs index --json` field for field. A viewer whose numbers
  // cannot be checked against the CLI is a second source of truth.
  sendJson(res, 200, { index, l0: buildL0(index, annotations), walk_errors: walkErrors, source_errors: sourceErrors, main_root: mainRoot })
}

// READ-ONLY, and it has to stay that way: the write surface is one route,
// declared in one constant, and a test greps this file for a second one.
function routeAnnotations(res, { mainRoot }) {
  sendJson(res, 200, { digest: digestOf(mainRoot), main_root: mainRoot })
}

// The cross-skill view of one feature key. `skill` is deliberately NOT passed to
// collectIndexRows here: the whole point is to see qa-plan-orchestrator's plan
// run and qa-browser-test's execution of it side by side, which is the question
// an operator actually asks about a Jira key.
function routeFeatureAggregate(res, { mainRoot, floor, query }, feature) {
  const { index, walkErrors, sourceErrors } = indexOf({ mainRoot, floor, now: query.get('now'), feature })
  const digest = digestOf(mainRoot)
  const aggregate = buildFeatureAggregate(index, { feature }, { countsByRun: digest.counts_by_run, countsByFeature: digest.counts_by_feature })
  if (!aggregate) {
    // Same honesty as the per-skill route: "has no run directory" is a claim
    // about the disk, and a walk BLINDED by an EACCES cannot make it.
    const blinded = walkErrors.length > 0 || sourceErrors.length > 0
    return sendJson(res, 404, {
      error: blinded ? 'FEATURE_NOT_FOUND_AND_SOURCE_SCAN_BLINDED' : 'NO_SUCH_FEATURE',
      detail: blinded
        ? `${feature} was not found, but ${walkErrors.length} directories could not be read and `
          + `${sourceErrors.length} run sources were rejected — this may be a source problem rather than a wrong key`
        : `${feature} has no run directory under any skill in ${mainRoot}/output`,
      walk_errors: walkErrors,
      source_errors: sourceErrors,
    })
  }
  return sendJson(res, 200, { aggregate, walk_errors: walkErrors, source_errors: sourceErrors })
}

function routeFeature(res, { mainRoot, floor, query }, skill, feature) {
  const { index, walkErrors, sourceErrors } = indexOf({ mainRoot, floor, now: query.get('now'), skill, feature })
  const timeline = buildFeatureTimeline(index, { skill, feature }, { countsByRun: digestOf(mainRoot).counts_by_run })
  if (!timeline) {
    // The walk errors ride along on the 404. "Has no run directory" is a claim
    // about the disk; if the walk was BLINDED by an EACCES the honest answer is
    // "could not look", and answering the first when the second is true turns a
    // permissions problem into "you typed the wrong key".
    const blinded = walkErrors.length > 0 || sourceErrors.length > 0
    return sendJson(res, 404, {
      error: blinded ? 'FEATURE_NOT_FOUND_AND_SOURCE_SCAN_BLINDED' : 'NO_SUCH_FEATURE',
      detail: blinded
        ? `${skill}/${feature} was not found, but ${walkErrors.length} directories could not be read and `
          + `${sourceErrors.length} run sources were rejected — this may be a source problem rather than a wrong key`
        : `${skill}/${feature} has no run directory under ${mainRoot}/output`,
      walk_errors: walkErrors,
      source_errors: sourceErrors,
    })
  }
  return sendJson(res, 200, { timeline, walk_errors: walkErrors, source_errors: sourceErrors })
}

function routeRun(res, { mainRoot }, skill, feature, runId) {
  const found = reportFor({ mainRoot, skill, feature, runId })
  if (!found) return sendError(res, 404, 'NO_SUCH_RUN', `${skill}/${feature}/${runId} is not on disk`)
  const profile = skillProfile(skill)

  // The walk happens HERE, at the edge, and is handed to the reducer as data.
  // buildRunDetail is pinned pure, so it cannot look at the disk itself — which
  // is the property that lets it run against a half-written run directory. The
  // ledger alone shows only what a phase declared: 26 files on BCIN-8194's
  // pilot against 190 actually there.
  const resolveOwnership = profile.shouldProjectArtifactOwnership?.(found.report)
    ? (file) => profile.resolveArtifactOwnership(file, { runDir: found.run_dir })
    : undefined
  const scanned = scanRunDir(found.run_dir, { resolveOwnership })
  const manifestPath = join(found.run_dir, 'coverage_execution_manifest.json')
  let coverageManifest = null
  if (skill === 'qa-browser-test' && existsSync(manifestPath)) {
    try { coverageManifest = JSON.parse(readFileSync(manifestPath, 'utf8')) } catch { coverageManifest = null }
  }
  const executionContract = skill === 'qa-browser-test'
    ? resolveExecutionContract({ coverageManifest, sourcePath: manifestPath, scannedFiles: scanned.files })
    : null
  const executionEvidence = skill === 'qa-browser-test'
    ? resolveExecutionEvidence(collectRunInputs(found.run_dir, {
        costEventsFilename: profile.costEvents,
      }))
    : null
  const readOptionalJson = (relativePath) => {
    const path = join(found.run_dir, relativePath)
    if (!existsSync(path)) return null
    try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
  }
  const runtimeEvidence = skill === 'qa-browser-test' ? {
    browserConnectivity: readOptionalJson('context/browser_preflight.json'),
    inventoryReuse: readOptionalJson('context/inventory_reuse_manifest.json'),
    laneAccounts: readOptionalJson('context/lane_account_selection.json'),
  } : null
  const detail = buildRunDetail({
    report: found.report,
    phaseNotes: profile.phaseNotes,
    scanned,
    executionContract,
    executionEvidence,
    runtimeEvidence,
    liveProgress: skill === 'qa-browser-test' ? readLiveProgress(found.run_dir) : null,
  })
  if (!detail) return sendError(res, 404, 'NO_REPORT', `${runId} has no report and none could be computed`)
  // Server-edge decoration, AFTER the pure view model has already reduced the
  // run report (design §3.3). `buildRunDetail` may only PROPOSE a relocation
  // candidate — it cannot touch disk — so this is where that candidate is
  // resolved and confined against the run directory before the page ever
  // sees a link. A dangling or outside-run candidate becomes no `open_path`
  // at all, never a link built from a string prefix.
  const sourceIdentity = found.run_source?.identity ?? {}
  const decoratedDetail = { ...detail, run: {
    ...detail.run,
    skill,
    feature,
    run_id: runId,
    source_kind: found.run_source?.sourceKind ?? 'managed',
    dashboard_key: found.run_source?.dashboardKey ?? runId,
    campaign: sourceIdentity.campaign ?? null,
    lane: sourceIdentity.lane ?? null,
    trial: sourceIdentity.trial ?? null,
    attempt: sourceIdentity.attempt ?? null,
    reporting_role: sourceIdentity.reporting_role ?? null,
    canonical_status: sourceIdentity.canonical_status ?? null,
    trial_status: found.run_source?.indexRow?.status ?? null,
    terminal: sourceIdentity.terminal === true,
    scored: sourceIdentity.scored === true,
    read_only: found.run_source?.readOnly === true,
  }, artifacts: decorateArtifactOpenPaths({
    artifacts: detail.artifacts,
    runDir: found.run_dir,
    confineFile: confineExistingFile,
    sha256File: (path) => sha256ExistingFile(found.run_dir, path),
  }) }
  return sendJson(res, 200, {
    detail: decoratedDetail,
    source: found.source,
    // Null on every recompute branch: there the served numbers ARE the
    // reduction, so there is no committed claim to check them against.
    provenance: found.provenance ?? null,
    run_dir: found.run_dir,
    notice: found.notice ?? null,
    annotations: annotationsFor({ mainRoot, skill, feature, runId }),
  })
}

// Resolution and confinement in one place, so no caller can do half of it.
//
// BOTH SIDES ARE CANONICAL, and the root is canonicalized FIRST. Resolving the
// request against the un-realpath'd run dir and comparing to the realpath'd one
// compares two spellings of the same directory: on macOS `/var/...` and
// `/private/var/...` are one place, the prefix check fails, and every legitimate
// artifact under a symlinked root is refused as a traversal. Canonicalizing the
// root before resolving makes the comparison well-formed, and realpathing the
// candidate closes the other direction — a symlink inside the run dir pointing
// at /etc passes a plain string-prefix check and lands outside anyway.
function confine(runDir, requested) {
  const root = realpathSync(runDir)
  const candidate = resolve(root, requested)
  const real = existsSync(candidate) ? realpathSync(candidate) : candidate
  return real === root || real.startsWith(root + sep) ? real : null
}

// `decorateArtifactOpenPaths` needs both halves of "is this openable" — inside
// the run directory AND actually a file on disk right now — collapsed into
// one injected function, so the pure decorator never has to know about `fs`.
// `confine` alone answers the first question; a relocation destination that
// was never written, or was since cleaned up, passes it (it is still a
// syntactically in-run path) and must not become a link anyway.
function confineExistingFile(runDir, requested) {
  const real = confine(runDir, requested)
  if (!real) return null
  try { return statSync(real).isFile() ? real : null } catch { return null }
}

function sha256ExistingFile(runDir, requested) {
  const result = readConfinedArtifact({ runDir, requested, maxBytes: MAX_ARTIFACT_BYTES })
  if (!result.ok) return null
  return createHash('sha256').update(result.bytes).digest('hex')
}

// `diff`/`patch` are here for the raw change diffs phase 1 saves alongside its
// prose summary. Served as octet-stream they DOWNLOAD instead of opening in the
// viewer, which defeats the reason for keeping them: checking a traceability
// claim against the hunks it was drawn from. Widening this list never widens
// what may be read — `confine()` is the boundary — and `x-content-type-options:
// nosniff` still goes out on every response, so nothing here becomes an active
// document on this origin.
const TEXTUAL = /\.(md|json|jsonl|txt|ya?ml|csv|xmindmark|log|prompt|html?|mjs|js|diff|patch)$/i

// `roundArchival.mjs` renames a rejected round's output to
// `<original-name>.rejected-<compact-timestamp>` (workflowStateDefaults.mjs's
// `nowCompactTimestamp`), never touching the original extension. A served
// `open_path` for a relocated row is that archived sibling, so classifying it
// by its own filename would call a rejected `.md` an octet-stream and the
// rendered-Markdown negotiation below would fail on real bytes for no reason
// tied to size, confinement or content — only to a filename convention this
// route already knows.
const REJECTED_ARCHIVE_SUFFIX = /\.rejected-\d{8}_\d{6}Z$/
const withoutArchiveSuffix = (path) => path.replace(REJECTED_ARCHIVE_SUFFIX, '')

const artifactContentType = (path) => {
  const named = withoutArchiveSuffix(path)
  if (/\.png$/i.test(named)) return 'image/png'
  return TEXTUAL.test(named) ? 'text/plain; charset=utf-8' : 'application/octet-stream'
}

// The page renders an artifact into ONE text node, and `trace.jsonl` on a long
// run is unbounded. Past this the browser tab is the thing that dies, so the
// refusal is explicit and names the size — the path is on screen, so the
// operator can open the file directly. Truncating instead would serve bytes
// whose sha does not match the report, which is worse than refusing.
const MAX_ARTIFACT_BYTES = 8 * 1024 * 1024

function sendArtifactRefusal(res, result, requested, runDir) {
  if (result.reason === 'outside') {
    return sendError(res, 403, 'OUTSIDE_RUN_DIR', `${requested} resolves outside ${runDir}`)
  }
  if (result.reason === 'too_large') {
    return sendError(res, 413, 'ARTIFACT_TOO_LARGE',
      `${requested} is ${result.size} bytes, over the ${MAX_ARTIFACT_BYTES}-byte viewer cap — open it directly at ${result.servedPath}`)
  }
  return sendError(res, 404, 'NO_SUCH_ARTIFACT', `${requested} is not a file in the run directory`)
}

function routeArtifact(res, { mainRoot, query }) {
  const [skill, feature, runId, requested] = ['skill', 'feature', 'run', 'path'].map((key) => query.get(key))
  if (!skill || !feature || !runId || !requested) {
    return sendError(res, 400, 'MISSING_COORDINATES', 'skill, feature, run and path are all required — the first three are what confine the fourth')
  }
  if (![skill, feature, runId].every(isSafeSegment)) {
    return sendError(res, 400, 'INVALID_LAYOUT_SEGMENT', 'skill, feature and run must be safe directory names')
  }

  const source = RUN_SOURCES.resolve({ mainRoot }, { skill, feature, runId })
  if (!source) return sendError(res, 404, 'NO_SUCH_RUN', `${skill}/${feature}/${runId} is not on disk`)
  const runDir = source.runDir

  const result = readConfinedArtifact({ runDir, requested, maxBytes: MAX_ARTIFACT_BYTES })
  if (!result.ok) return sendArtifactRefusal(res, result, requested, runDir)
  const { bytes, servedPath: target } = result
  if (query.get('view') === 'rendered' && /\.md$/i.test(withoutArchiveSuffix(target))) {
    const raw = bytes.toString('utf8')
    return sendJson(res, 200, { kind: 'markdown', raw, html: renderMarkdown(raw) }, {
      'x-content-type-options': 'nosniff',
      'x-artifact-sha256': createHash('sha256').update(bytes).digest('hex'),
    })
  }
  res.writeHead(200, {
    'content-type': artifactContentType(target),
    // An artifact is whatever a phase wrote — including `.html` drafts. Without
    // this a browser sniffs one into an active document on this origin.
    'x-content-type-options': 'nosniff',
    'content-length': bytes.length,
    // Served so a caller can check the bytes against the report's own hash
    // without a second read — the L3 "serves real bytes" claim, verifiable.
    'x-artifact-sha256': createHash('sha256').update(bytes).digest('hex'),
    'cache-control': 'no-store',
  })
  res.end(bytes)
}

// --- the one write route ---------------------------------------------------

// An annotation is a paragraph, not a payload. Capped well below the model's
// own 8 KB body limit's worth of slack so a client cannot make the server hold
// an arbitrary buffer before validation ever runs.
const MAX_ANNOTATION_BYTES = 64 * 1024

/** Read a bounded JSON body. Resolves `{ body }` or `{ error, detail }` — never rejects. */
function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    let size = 0
    let settled = false
    const finish = (value) => { if (!settled) { settled = true; resolve(value) } }

    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_ANNOTATION_BYTES) {
        // PAUSED, not destroyed. Destroying the socket here kills it before the
        // 413 has been written, so the client sees a dropped connection rather
        // than the refusal and its reason — a silent failure produced by the
        // code that was trying to report one. The caller closes the socket
        // after the response is flushed.
        req.pause()
        return finish({
          error: 'BODY_TOO_LARGE',
          detail: `annotation body is over the ${MAX_ANNOTATION_BYTES}-byte cap`,
          overflow: true,
        })
      }
      chunks.push(chunk)
    })
    req.on('error', (error) => finish({ error: 'BODY_READ_FAILED', detail: String(error?.message ?? error) }))
    req.on('end', () => {
      try {
        finish({ body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') })
      } catch (error) {
        finish({ error: 'BODY_NOT_JSON', detail: String(error?.message ?? error) })
      }
    })
  })
}

// The author is read from git config at the EDGE, not taken from the request.
// A client-supplied author on a localhost tool with no auth is a field that
// says whatever the client typed, which is worse than a field that says
// "unknown" — it looks like attribution.
function authorFrom(mainRoot) {
  const result = spawnSync('git', ['-C', mainRoot, 'config', 'user.email'], { encoding: 'utf8' })
  const email = String(result.stdout ?? '').trim()
  return email || 'unknown'
}

async function routeAnnotate(req, res, { mainRoot }) {
  const parsed = await readJsonBody(req)
  if (parsed.error) {
    // The rest of an oversized upload is dropped once the refusal is on the
    // wire, so the server does not keep reading something it has already
    // decided to reject.
    if (parsed.overflow) res.once('finish', () => req.destroy())
    return sendError(res, parsed.overflow ? 413 : 400, parsed.error, parsed.detail)
  }

  const { target = {}, severity, body, retracted, annotation_id: existingId } = parsed.body ?? {}
  const [skill, feature, runId] = [target.skill, target.feature, target.run_id]

  // Refused BEFORE the run-existence check and with 403, not 404. A 404 would
  // read as "no such run" and hide a traversal attempt behind a typo.
  if (![skill, feature, runId].every((segment) => typeof segment === 'string' && isSafeSegment(segment))) {
    return sendError(res, 403, 'INVALID_LAYOUT_SEGMENT',
      'target.skill, target.feature and target.run_id must be safe directory names — they are what confine the write')
  }
  if (!RUN_SOURCES.resolve({ mainRoot }, { skill, feature, runId })) {
    return sendError(res, 404, 'NO_SUCH_RUN', `${skill}/${feature}/${runId} is not on disk — annotations attach to real runs`)
  }

  const record = buildAnnotation({
    // An existing id makes this a CORRECTION of that annotation rather than a
    // new one; the store keeps both records and the fold resolves them.
    id: typeof existingId === 'string' && existingId.trim() ? existingId.trim() : newAnnotationId(),
    createdAt: new Date().toISOString(),
    author: authorFrom(mainRoot),
    target,
    severity,
    body,
    retracted,
  })

  const written = appendAnnotation(mainRoot, record)
  if (!written.written) return sendError(res, 400, 'INVALID_ANNOTATION', written.errors.join('; '))
  return sendJson(res, 201, { annotation: record })
}

// Read back with the run, so a note renders on the row it was written against
// without a second request the page could forget to make.
function annotationsFor({ mainRoot, skill, feature, runId }) {
  const { records, unparsable_lines: unparsable, error } = readAnnotations(mainRoot, skill, feature, runId)
  return {
    by_target: annotationsByTarget(records),
    totals: annotationTotals(records),
    // Surfaced rather than swallowed: a store that quietly drops what it cannot
    // parse reports fewer annotations than were written and gives no hint.
    unparsable_lines: unparsable,
    error,
  }
}

const SEGMENTS_OK = (segments) => segments.every(isSafeSegment)

// A malformed escape (`%zz`) throws out of decodeURIComponent. It comes back as
// the raw segment, which isSafeSegment then refuses — a 400 naming the segment
// rather than a 500 naming a URI decoder.
const decodeSegments = (segments) => segments.map((segment) => {
  try { return decodeURIComponent(segment) } catch { return segment }
})

// The socket is bound to 127.0.0.1, which stops a remote client CONNECTING —
// it does not stop a page on a hostile origin from resolving its own hostname
// to 127.0.0.1 and having the victim's browser make the request for it (DNS
// rebinding). This server hands back file contents, so the Host header is
// checked against the loopback names a real local client sends.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

// Hostnames are case-insensitive, and a bare IPv6 literal has colons that are
// not a port. A naive `.replace(/:\d+$/, '')` turns `::1` into `::` — which is
// why the `'::1'` entry above was unreachable — and a case-sensitive compare
// refuses a browser that sent `LOCALHOST`.
function hostName(header) {
  const host = String(header).trim().toLowerCase()
  if (host.startsWith('[')) return host.slice(0, host.indexOf(']') + 1)
  return host.split(':').length > 2 ? host : host.replace(/:\d+$/, '')
}

const hostAllowed = (header) => {
  if (!header) return true // HTTP/1.0 and curl --http1.0 send none; nothing to rebind with.
  return LOOPBACK_HOSTS.has(hostName(header))
}

const rawRequestPath = (requestUrl) => {
  const target = String(requestUrl || '')
  if (target.startsWith('/')) return target.split(/[?#]/, 1)[0]
  return target.match(/^[a-z][a-z\d+.-]*:\/\/[^/]*(\/[^?#]*)/i)?.[1] || ''
}

const schemeRelativeRequestTarget = (requestUrl) => String(requestUrl || '').startsWith('//')

const traversalShapedAssetPath = (requestUrl) => {
  const rawPath = rawRequestPath(requestUrl)
  if (!rawPath.startsWith('/assets/')) return false
  try {
    const decoded = decodeURIComponent(rawPath)
    return decoded.includes('\\') || decoded.split('/').some((segment) => segment === '.' || segment === '..')
  } catch {
    return true
  }
}

const revisionMismatch = (res, expected, received) => sendJson(res, 409, {
  error: 'dashboard_revision_mismatch',
  detail: `Dashboard revision ${received || 'unknown'} does not match this server's ${expected}. Reload the dashboard to use one coherent runtime.`,
  remedy: 'reload_dashboard',
})

const sendDashboardAsset = (res, asset, revision) => {
  res.writeHead(200, {
    'content-type': asset.contentType,
    'content-length': asset.bytes.length,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    [DASHBOARD_REVISION_HEADER]: revision,
  })
  res.end(asset.bytes)
}

const routeDashboardAsset = (res, path, snapshot) => {
  const exact = snapshot.assets[path]
  if (exact) return sendDashboardAsset(res, exact, snapshot.revision)
  const match = path.match(/^\/assets\/([^/]+)\//)
  if (match && match[1] !== snapshot.revision) {
    return revisionMismatch(res, snapshot.revision, match[1])
  }
  return sendError(res, 404, 'NO_SUCH_ASSET', path)
}

const refuseNonLoopback = (req, res) => {
  if (hostAllowed(req.headers?.host)) return false
  res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify({
    error: 'NON_LOOPBACK_HOST',
    detail: `Host ${req.headers.host} is not a loopback name. This viewer serves run artifacts and is localhost-only.`,
  }))
  return true
}

const refuseUnexpectedMutation = (req, res, path) => {
  if (!MUTATING_METHODS.has(req.method) || isWriteSurface(req, path)) return false
  res.writeHead(405, {
    allow: `GET, HEAD, ${WRITE_SURFACE.method} ${WRITE_SURFACE.path}`,
    'content-type': 'application/json; charset=utf-8',
  })
  res.end(JSON.stringify({
    error: 'NOT_THE_WRITE_SURFACE',
    detail: `this dashboard has exactly one write path, ${WRITE_SURFACE.method} ${WRITE_SURFACE.path} (operator annotations). `
      + 'There is no re-running a phase, no editing run state and no approving a gate.',
  }))
  return true
}

const refuseRevisionMismatch = (req, res, path, snapshot) => {
  const requestedRevision = req.headers?.[DASHBOARD_REVISION_HEADER]
  if (!path.startsWith('/api/') || !requestedRevision || requestedRevision === snapshot.revision) return false
  revisionMismatch(res, snapshot.revision, requestedRevision)
  return true
}

const routeFeatureRequest = (res, context, path) => {
  const feature = path.match(/^\/api\/feature\/([^/]+)\/([^/]+)$/)
  if (feature) {
    const [skill, key] = decodeSegments(feature.slice(1))
    if (!SEGMENTS_OK([skill, key])) sendError(res, 400, 'INVALID_LAYOUT_SEGMENT', `${skill}/${key} is not a safe directory name`)
    else routeFeature(res, context, skill, key)
    return true
  }
  const aggregate = path.match(/^\/api\/feature\/([^/]+)$/)
  if (!aggregate) return false
  const [key] = decodeSegments(aggregate.slice(1))
  if (!SEGMENTS_OK([key])) sendError(res, 400, 'INVALID_LAYOUT_SEGMENT', `${key} is not a safe directory name`)
  else routeFeatureAggregate(res, context, key)
  return true
}

const routeRunRequest = (res, context, path) => {
  const match = path.match(/^\/api\/run\/([^/]+)\/([^/]+)\/([^/]+)$/)
  if (!match) return false
  const [skill, key, runId] = decodeSegments(match.slice(1))
  if (!SEGMENTS_OK([skill, key, runId])) sendError(res, 400, 'INVALID_LAYOUT_SEGMENT', `${skill}/${key}/${runId} is not a safe directory name`)
  else routeRun(res, context, skill, key, runId)
  return true
}

const routeApiRequest = (req, res, context, path) => {
  if (isWriteSurface(req, path)) return routeAnnotate(req, res, context)
  if (path === '/api/index') return routeIndex(res, context)
  if (path === '/api/annotations') return routeAnnotations(res, context)
  if (path === '/api/artifact') return routeArtifact(res, context)
  if (routeFeatureRequest(res, context, path)) return
  if (routeRunRequest(res, context, path)) return
  return sendError(res, 404, 'NO_SUCH_ROUTE', path)
}

export function handleRequest(req, res, config) {
  if (refuseNonLoopback(req, res)) return
  if (schemeRelativeRequestTarget(req.url)) return sendError(res, 404, 'NO_SUCH_ROUTE', 'scheme-relative request target refused')
  if (traversalShapedAssetPath(req.url)) return sendError(res, 404, 'NO_SUCH_ASSET', 'asset path refused')
  const url = new URL(req.url, 'http://127.0.0.1')
  const path = url.pathname
  if (refuseUnexpectedMutation(req, res, path)) return
  if (path === '/' || path === '/index.html') {
    return sendDashboardAsset(res, config.dashboardAssets.assets['/'], config.dashboardAssets.revision)
  }
  if (path.startsWith('/assets/')) return routeDashboardAsset(res, path, config.dashboardAssets)
  if (refuseRevisionMismatch(req, res, path, config.dashboardAssets)) return
  return routeApiRequest(req, res, { ...config, query: url.searchParams }, path)
}

/** Effect: start the viewer. Returns the http.Server so a test can close it. */
export function startServer({
  mainRoot,
  port = DEFAULT_PORT,
  floor = null,
  dashboardAssetManifest = DASHBOARD_ASSET_MANIFEST,
} = {}) {
  const dashboardAssets = snapshotDashboardAssets({ manifest: dashboardAssetManifest })
  const config = { mainRoot, floor: floor || null, dashboardAssets }
  // An unexpected throw must reach the operator as a message, not as a hung
  // fetch — the tool exists to make silent failure loud.
  //
  // BOTH shapes are caught. The annotate route is async, so a rejection inside
  // it escapes a bare try/catch entirely: node reports an unhandled rejection
  // on stderr and the client's fetch never settles, which is precisely the
  // silent failure this handler exists to prevent. The sync catch stays for
  // every other route, which still throws synchronously.
  const fail = (res, error) => sendError(res, 500, 'HANDLER_THREW', String(error?.message ?? error))
  const server = createServer((req, res) => {
    try {
      Promise.resolve(handleRequest(req, res, config)).catch((error) => fail(res, error))
    } catch (error) {
      fail(res, error)
    }
  })
  server.listen(port, '127.0.0.1')
  return server
}

export function main(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  if (options.error) {
    io.error(`${options.error}\n\n${USAGE}`)
    return 2
  }

  const mainRoot = options.mainRoot || resolveMainRepoRoot()
  const server = startServer({ mainRoot, port: options.port, floor: options.floor || null })

  // The port is fixed at 4317 and .claude/launch.json pins it, so a second
  // `preview_start` is the COMMON case, not the exotic one. Without this it
  // exits on an uncaught EADDRINUSE stack that says nothing about what to do.
  server.on('error', (error) => {
    io.error(error.code === 'EADDRINUSE'
      ? `Port ${options.port} is already in use — another run-dashboard is probably running. `
        + `Open http://127.0.0.1:${options.port}, or start this one with --port 0 for any free port.`
      : `Could not listen on port ${options.port}: ${error.code ?? error.message}`)
    process.exitCode = 4
    server.close()
  })

  server.once('listening', () => {
    io.log(`run-trace dashboard on http://127.0.0.1:${server.address().port}`)
    io.log(`  writes: annotations only, to ${annotationsRootFor(mainRoot)}`)
    io.log(`  main root: ${mainRoot}`)
    if (options.floor) io.log(`  eligibility floor: ${options.floor}`)
  })
  return 0
}

if (isMainModule(import.meta.url)) {
  const code = main()
  if (code !== 0) process.exit(code)
}

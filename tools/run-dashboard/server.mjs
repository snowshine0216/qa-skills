#!/usr/bin/env node
// The run-trace dashboard — a thin, READ-ONLY viewer. Localhost operator tool.
//
// It computes nothing. S6 reduced each run's trace into run_report.json, S7
// reduced the run tree into the cross-run index, and S9's view model decided
// what a row says; this file is the I/O edge that hands those three their
// inputs and serializes their output. The pattern is
// skills/fix-tracker/scripts/server.mjs, kept deliberately close to it.
//
// READ-ONLY IS STRUCTURAL, NOT A CONVENTION.
//
//   * Every mutating method is refused at the top of the handler with 405. The
//     parent plan's S9 included `POST /api/annotate`; plan decision 2 cut it,
//     because annotations are only worth building once something consumes them
//     and no `lib/eval-harness` consumer exists across four handoffs.
//   * A stale or absent run_report.json is rebuilt IN MEMORY through
//     buildRunReport, never through generateRunReport — that one writes two
//     files, and a viewer that rewrites the thing it is viewing is not a
//     viewer. The response says which of the two you are looking at.
//   * There is no control plane: nothing here re-runs a phase, edits run state
//     or approves a gate.
//
// `/api/artifact` is the only route that reads arbitrary bytes, and it is
// CONFINED: the run directory is derived from safe segments, the requested path
// is resolved against it, both sides are realpath'd, and anything landing
// outside is 403 — not 404, which would read as "no such file" and hide the
// attempt.
import { createServer } from 'node:http'
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCrossRunIndex } from '../../lib/run-trace/crossRunIndex.mjs'
import { collectIndexRows } from '../../lib/run-trace/indexIo.mjs'
import { buildL0, buildFeatureTimeline, buildRunDetail } from '../../lib/run-trace/dashboard/viewModel.mjs'
import { buildRunReport } from '../../lib/run-trace/report.mjs'
import { collectRunInputs, RUN_REPORT_FILENAME } from '../../lib/run-trace/reportIo.mjs'
import { isSafeSegment, runDirFor } from '../../lib/run-trace/layout.mjs'
import { resolveMainRepoRoot } from '../../lib/run-trace/paths.mjs'
import { isMainModule } from '../../lib/isMainModule.mjs'
import { skillProfile } from './skillRegistry.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const PAGE = join(SCRIPT_DIR, 'static', 'dashboard.html')
const DEFAULT_PORT = 4317

// Named so the read-only test can tell "the refusal list" from "a route". The
// list is the only place any of these strings may appear in this file.
const MUTATING_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH'])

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

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(payload)
}

const sendError = (res, status, code, detail) => sendJson(res, status, { error: code, detail })

// --- the reducers, given their inputs --------------------------------------

// `now` is a query parameter so the answer is REPRODUCIBLE: run status is
// measured against it, and a page that read the clock itself could not be
// diffed against `runTrace.mjs index --now <same>`. Absent, the edge supplies
// the real clock, exactly as the CLI does.
function indexOf({ mainRoot, floor, now, skill = null, feature = null }) {
  const { rows, walkErrors } = collectIndexRows({ mainRoot, skill, feature, now: now || new Date().toISOString() })
  return { index: buildCrossRunIndex(rows, { floor }), walkErrors }
}

// The committed report is served as-is when it is at least as new as the trace
// that produced it. When it is absent or older, the reducer runs over the live
// directory instead — the property tracePurity.test.mjs exists to guarantee —
// and the response says so, because "these are yesterday's numbers" and "these
// were computed just now" are different claims about the same screen.
function reportFor({ mainRoot, skill, feature, runId }) {
  const runDir = runDirFor(mainRoot, skill, feature, runId)
  if (!existsSync(runDir)) return null

  const reportPath = join(runDir, RUN_REPORT_FILENAME)
  const onDisk = existsSync(reportPath)
  if (onDisk && !isStale(runDir, reportPath)) {
    try {
      return { report: JSON.parse(readFileSync(reportPath, 'utf8')), source: 'on_disk', run_dir: runDir }
    } catch {
      // A corrupt report is not an absent one. Fall through and recompute, but
      // say which happened rather than silently serving different numbers.
      return { ...computed(runDir, skill), source: 'recomputed_unparsable_report', run_dir: runDir }
    }
  }
  return { ...computed(runDir, skill), source: onDisk ? 'recomputed_stale' : 'recomputed_absent', run_dir: runDir }
}

function computed(runDir, skill) {
  const inputs = collectRunInputs(runDir)
  return {
    report: buildRunReport({
      ...inputs,
      pipeline: skillProfile(skill).pipeline,
      generatedAt: new Date().toISOString(),
    }),
  }
}

const mtime = (path) => { try { return statSync(path).mtimeMs } catch { return 0 } }

const isStale = (runDir, reportPath) => {
  const stamped = mtime(reportPath)
  return ['trace.jsonl', 'cost_events.jsonl', 'events.jsonl'].some((name) => mtime(join(runDir, name)) > stamped)
}

// --- routes ----------------------------------------------------------------

function routeIndex(res, { mainRoot, floor, query }) {
  const { index, walkErrors } = indexOf({ mainRoot, floor, now: query.get('now') })
  // The raw index is returned BESIDE the view so `/api/index` can be diffed
  // against `runTrace.mjs index --json` field for field. A viewer whose numbers
  // cannot be checked against the CLI is a second source of truth.
  sendJson(res, 200, { index, l0: buildL0(index), walk_errors: walkErrors, main_root: mainRoot })
}

function routeFeature(res, { mainRoot, floor, query }, skill, feature) {
  const { index, walkErrors } = indexOf({ mainRoot, floor, now: query.get('now'), skill, feature })
  const timeline = buildFeatureTimeline(index, { skill, feature })
  if (!timeline) return sendError(res, 404, 'NO_SUCH_FEATURE', `${skill}/${feature} has no run directory under ${mainRoot}/output`)
  return sendJson(res, 200, { timeline, walk_errors: walkErrors })
}

function routeRun(res, { mainRoot }, skill, feature, runId) {
  const found = reportFor({ mainRoot, skill, feature, runId })
  if (!found) return sendError(res, 404, 'NO_SUCH_RUN', `${skill}/${feature}/${runId} is not on disk`)

  const detail = buildRunDetail({ report: found.report, phaseNotes: skillProfile(skill).phaseNotes })
  if (!detail) return sendError(res, 404, 'NO_REPORT', `${runId} has no report and none could be computed`)
  return sendJson(res, 200, { detail, source: found.source, run_dir: found.run_dir })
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

const TEXTUAL = /\.(md|json|jsonl|txt|ya?ml|csv|xmindmark|log|prompt|html?|mjs|js)$/i

function routeArtifact(res, { mainRoot, query }) {
  const [skill, feature, runId, requested] = ['skill', 'feature', 'run', 'path'].map((key) => query.get(key))
  if (!skill || !feature || !runId || !requested) {
    return sendError(res, 400, 'MISSING_COORDINATES', 'skill, feature, run and path are all required — the first three are what confine the fourth')
  }
  if (![skill, feature, runId].every(isSafeSegment)) {
    return sendError(res, 400, 'INVALID_LAYOUT_SEGMENT', 'skill, feature and run must be safe directory names')
  }

  const runDir = runDirFor(mainRoot, skill, feature, runId)
  if (!existsSync(runDir)) return sendError(res, 404, 'NO_SUCH_RUN', `${skill}/${feature}/${runId} is not on disk`)

  const target = confine(runDir, requested)
  if (!target) return sendError(res, 403, 'OUTSIDE_RUN_DIR', `${requested} resolves outside ${runDir}`)
  if (!existsSync(target) || !statSync(target).isFile()) return sendError(res, 404, 'NO_SUCH_ARTIFACT', `${requested} is not a file in the run directory`)

  const bytes = readFileSync(target)
  res.writeHead(200, {
    'content-type': TEXTUAL.test(target) ? 'text/plain; charset=utf-8' : 'application/octet-stream',
    'content-length': bytes.length,
    // Served so a caller can check the bytes against the report's own hash
    // without a second read — the L3 "serves real bytes" claim, verifiable.
    'x-artifact-sha256': createHash('sha256').update(bytes).digest('hex'),
    'cache-control': 'no-store',
  })
  res.end(bytes)
}

const SEGMENTS_OK = (segments) => segments.every(isSafeSegment)

// A malformed escape (`%zz`) throws out of decodeURIComponent. It comes back as
// the raw segment, which isSafeSegment then refuses — a 400 naming the segment
// rather than a 500 naming a URI decoder.
const decodeSegments = (segments) => segments.map((segment) => {
  try { return decodeURIComponent(segment) } catch { return segment }
})

export function handleRequest(req, res, config) {
  if (MUTATING_METHODS.has(req.method)) {
    res.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'application/json; charset=utf-8' })
    return res.end(JSON.stringify({ error: 'READ_ONLY', detail: 'this dashboard has no write path: no annotations, no re-runs, no gate approvals' }))
  }

  const url = new URL(req.url, 'http://127.0.0.1')
  // Matched RAW, decoded per segment. Decoding the whole pathname first turns
  // `%2f` into a separator, so `/api/feature/..%2f..%2fetc/x` stops matching the
  // two-segment route and falls through to a generic 404 — a traversal attempt
  // reported as a typo. Per-segment decoding keeps it one segment, which
  // isSafeSegment then refuses by name.
  const path = url.pathname
  const context = { ...config, query: url.searchParams }

  if (path === '/' || path === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    return createReadStream(PAGE).pipe(res)
  }
  if (path === '/api/index') return routeIndex(res, context)
  if (path === '/api/artifact') return routeArtifact(res, context)

  const feature = path.match(/^\/api\/feature\/([^/]+)\/([^/]+)$/)
  if (feature) {
    const [skill, key] = decodeSegments(feature.slice(1))
    if (!SEGMENTS_OK([skill, key])) return sendError(res, 400, 'INVALID_LAYOUT_SEGMENT', `${skill}/${key} is not a safe directory name`)
    return routeFeature(res, context, skill, key)
  }

  const run = path.match(/^\/api\/run\/([^/]+)\/([^/]+)\/([^/]+)$/)
  if (run) {
    const [skill, key, runId] = decodeSegments(run.slice(1))
    if (!SEGMENTS_OK([skill, key, runId])) return sendError(res, 400, 'INVALID_LAYOUT_SEGMENT', `${skill}/${key}/${runId} is not a safe directory name`)
    return routeRun(res, context, skill, key, runId)
  }

  return sendError(res, 404, 'NO_SUCH_ROUTE', path)
}

/** Effect: start the viewer. Returns the http.Server so a test can close it. */
export function startServer({ mainRoot, port = DEFAULT_PORT, floor = null } = {}) {
  const config = { mainRoot, floor: floor || null }
  const server = createServer((req, res) => {
    try {
      handleRequest(req, res, config)
    } catch (error) {
      // An unexpected throw must reach the operator as a message, not as a hung
      // fetch — the tool exists to make silent failure loud.
      sendError(res, 500, 'HANDLER_THREW', String(error?.message ?? error))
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
  server.once('listening', () => {
    io.log(`run-trace dashboard (read-only) on http://127.0.0.1:${server.address().port}`)
    io.log(`  main root: ${mainRoot}`)
    if (options.floor) io.log(`  eligibility floor: ${options.floor}`)
  })
  return 0
}

if (isMainModule(import.meta.url)) {
  const code = main()
  if (code !== 0) process.exit(code)
}

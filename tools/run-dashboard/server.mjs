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
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCrossRunIndex } from '../../lib/run-trace/crossRunIndex.mjs'
import { collectIndexRows } from '../../lib/run-trace/indexIo.mjs'
import { buildL0, buildFeatureTimeline, buildFeatureAggregate, buildRunDetail } from '../../lib/run-trace/dashboard/viewModel.mjs'
import { buildRunReport } from '../../lib/run-trace/report.mjs'
import { collectRunInputs, RUN_REPORT_FILENAME } from '../../lib/run-trace/reportIo.mjs'
import { isSafeSegment, runDirFor } from '../../lib/run-trace/layout.mjs'
import { resolveMainRepoRoot } from '../../lib/run-trace/paths.mjs'
import { isMainModule } from '../../lib/isMainModule.mjs'
import { scanRunDir } from './runDirScan.mjs'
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
  const staleness = onDisk ? stalenessOf(runDir, reportPath) : 'absent'

  if (onDisk && staleness !== 'stale') {
    try {
      return {
        report: JSON.parse(readFileSync(reportPath, 'utf8')),
        // `on_disk_staleness_unknown` is its own answer. Reporting it as
        // `on_disk` would put a cyan "committed report" badge on numbers we
        // could not confirm are current.
        source: staleness === 'fresh' ? 'on_disk' : 'on_disk_staleness_unknown',
        run_dir: runDir,
      }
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
  const { pipeline } = skillProfile(skill)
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

const TRACE_FILES = ['trace.jsonl', 'cost_events.jsonl', 'events.jsonl']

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

  const times = TRACE_FILES.map((name) => mtime(join(runDir, name)))
  if (times.some((value) => value === null)) return 'unknown'
  return times.some((value) => value > stamped) ? 'stale' : 'fresh'
}

// --- routes ----------------------------------------------------------------

function routeIndex(res, { mainRoot, floor, query }) {
  const { index, walkErrors } = indexOf({ mainRoot, floor, now: query.get('now') })
  // The raw index is returned BESIDE the view so `/api/index` can be diffed
  // against `runTrace.mjs index --json` field for field. A viewer whose numbers
  // cannot be checked against the CLI is a second source of truth.
  sendJson(res, 200, { index, l0: buildL0(index), walk_errors: walkErrors, main_root: mainRoot })
}

// The cross-skill view of one feature key. `skill` is deliberately NOT passed to
// collectIndexRows here: the whole point is to see qa-plan-orchestrator's plan
// run and qa-browser-test's execution of it side by side, which is the question
// an operator actually asks about a Jira key.
function routeFeatureAggregate(res, { mainRoot, floor, query }, feature) {
  const { index, walkErrors } = indexOf({ mainRoot, floor, now: query.get('now'), feature })
  const aggregate = buildFeatureAggregate(index, { feature })
  if (!aggregate) {
    // Same honesty as the per-skill route: "has no run directory" is a claim
    // about the disk, and a walk BLINDED by an EACCES cannot make it.
    const blinded = walkErrors.length > 0
    return sendJson(res, 404, {
      error: blinded ? 'FEATURE_NOT_FOUND_AND_WALK_BLINDED' : 'NO_SUCH_FEATURE',
      detail: blinded
        ? `${feature} was not found, but ${walkErrors.length} directories could not be read — this may be a `
          + 'permissions problem rather than a wrong key'
        : `${feature} has no run directory under any skill in ${mainRoot}/output`,
      walk_errors: walkErrors,
    })
  }
  return sendJson(res, 200, { aggregate, walk_errors: walkErrors })
}

function routeFeature(res, { mainRoot, floor, query }, skill, feature) {
  const { index, walkErrors } = indexOf({ mainRoot, floor, now: query.get('now'), skill, feature })
  const timeline = buildFeatureTimeline(index, { skill, feature })
  if (!timeline) {
    // The walk errors ride along on the 404. "Has no run directory" is a claim
    // about the disk; if the walk was BLINDED by an EACCES the honest answer is
    // "could not look", and answering the first when the second is true turns a
    // permissions problem into "you typed the wrong key".
    const blinded = walkErrors.length > 0
    return sendJson(res, 404, {
      error: blinded ? 'FEATURE_NOT_FOUND_AND_WALK_BLINDED' : 'NO_SUCH_FEATURE',
      detail: blinded
        ? `${skill}/${feature} was not found, but ${walkErrors.length} directories could not be read — this may be a `
          + 'permissions problem rather than a wrong key'
        : `${skill}/${feature} has no run directory under ${mainRoot}/output`,
      walk_errors: walkErrors,
    })
  }
  return sendJson(res, 200, { timeline, walk_errors: walkErrors })
}

function routeRun(res, { mainRoot }, skill, feature, runId) {
  const found = reportFor({ mainRoot, skill, feature, runId })
  if (!found) return sendError(res, 404, 'NO_SUCH_RUN', `${skill}/${feature}/${runId} is not on disk`)

  // The walk happens HERE, at the edge, and is handed to the reducer as data.
  // buildRunDetail is pinned pure, so it cannot look at the disk itself — which
  // is the property that lets it run against a half-written run directory. The
  // ledger alone shows only what a phase declared: 26 files on BCIN-8194's
  // pilot against 190 actually there.
  const scanned = scanRunDir(found.run_dir)
  const detail = buildRunDetail({ report: found.report, phaseNotes: skillProfile(skill).phaseNotes, scanned })
  if (!detail) return sendError(res, 404, 'NO_REPORT', `${runId} has no report and none could be computed`)
  return sendJson(res, 200, { detail, source: found.source, run_dir: found.run_dir, notice: found.notice ?? null })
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

// The page renders an artifact into ONE text node, and `trace.jsonl` on a long
// run is unbounded. Past this the browser tab is the thing that dies, so the
// refusal is explicit and names the size — the path is on screen, so the
// operator can open the file directly. Truncating instead would serve bytes
// whose sha does not match the report, which is worse than refusing.
const MAX_ARTIFACT_BYTES = 8 * 1024 * 1024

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

  const { size } = statSync(target)
  if (size > MAX_ARTIFACT_BYTES) {
    return sendError(res, 413, 'ARTIFACT_TOO_LARGE',
      `${requested} is ${size} bytes, over the ${MAX_ARTIFACT_BYTES}-byte viewer cap — open it directly at ${target}`)
  }

  const bytes = readFileSync(target)
  res.writeHead(200, {
    'content-type': TEXTUAL.test(target) ? 'text/plain; charset=utf-8' : 'application/octet-stream',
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

export function handleRequest(req, res, config) {
  if (!hostAllowed(req.headers?.host)) {
    res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' })
    return res.end(JSON.stringify({
      error: 'NON_LOOPBACK_HOST',
      detail: `Host ${req.headers.host} is not a loopback name. This viewer serves run artifacts and is localhost-only.`,
    }))
  }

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
    // Read synchronously rather than streamed. A stream error fires AFTER the
    // 200 header is on the wire and asynchronously, so the try/catch in
    // startServer cannot see it: the operator gets a blank page and the process
    // dies on an uncaught 'error'. A ~45 KB page does not need a stream.
    let page
    try {
      page = readFileSync(PAGE)
    } catch (error) {
      return sendError(res, 500, 'PAGE_UNREADABLE', `${PAGE}: ${error.code ?? error.message}`)
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': page.length, 'cache-control': 'no-store' })
    return res.end(page)
  }
  if (path === '/api/index') return routeIndex(res, context)
  if (path === '/api/artifact') return routeArtifact(res, context)

  const feature = path.match(/^\/api\/feature\/([^/]+)\/([^/]+)$/)
  if (feature) {
    const [skill, key] = decodeSegments(feature.slice(1))
    if (!SEGMENTS_OK([skill, key])) return sendError(res, 400, 'INVALID_LAYOUT_SEGMENT', `${skill}/${key} is not a safe directory name`)
    return routeFeature(res, context, skill, key)
  }

  // One segment: the feature key across every skill. Matched AFTER the
  // two-segment route, so `/api/feature/<skill>/<key>` keeps its meaning and
  // existing links do not silently change what they answer.
  const aggregate = path.match(/^\/api\/feature\/([^/]+)$/)
  if (aggregate) {
    const [key] = decodeSegments(aggregate.slice(1))
    if (!SEGMENTS_OK([key])) return sendError(res, 400, 'INVALID_LAYOUT_SEGMENT', `${key} is not a safe directory name`)
    return routeFeatureAggregate(res, context, key)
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

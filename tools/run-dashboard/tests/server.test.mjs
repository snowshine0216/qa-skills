// The run-dashboard server — a READ-ONLY viewer over the S6/S7 reducers.
//
// Two properties are load-bearing and both are tested here rather than asserted
// in a comment:
//
//   READ-ONLY   the parent plan's S9 included `POST /api/annotate`; it is cut
//               (plan decision 2), so no mutating method may reach a handler.
//               A grep of the source for POST/PUT/DELETE is part of the test,
//               because a route added later would pass every other test here.
//   CONFINED    `/api/artifact` serves bytes off disk. Every path it accepts is
//               resolved and checked against the run directory, so `../` and an
//               absolute path pointing elsewhere are both refused with 403 —
//               not 404, which would read as "no such file" and hide the
//               attempt.
//
// The subprocess test is the one that proves the main guard fires and the
// process actually listens; the in-process tests exercise the routes.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync, utimesSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer, parseArgs } from '../server.mjs'
import { skillProfile } from '../skillRegistry.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const TOOL_ROOT = join(HERE, '..')
const REPO_ROOT = join(TOOL_ROOT, '..', '..')

const SKILL = 'qa-plan-orchestrator'
const FEATURE = 'BCIN-9999'
const RUN_ID = '20260728T034041Z-abcdef12'

const ARTIFACT_BODY = '# a real artifact\nwith bytes\n'

let mainRoot
let server
let base

// A minimal but REAL run tree: run.json for provenance, cost_events + trace so
// the reducer has something to reduce, and a committed run_report.json so the
// on-disk path is the one under test.
function seedRun() {
  const root = mkdtempSync(join(tmpdir(), 'run-dashboard-'))
  const runDir = join(root, 'output', SKILL, FEATURE, 'runs', RUN_ID)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'evidence.md'), ARTIFACT_BODY, 'utf8')

  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: RUN_ID, version_at_start: '0.15.53.0', git_sha: 'deadbeef', flags: [], feature_type: 'parity-port',
    started_at: '2026-07-28T03:41:06.650Z', finalized_at: '2026-07-28T11:45:02.553Z',
  }), 'utf8')

  writeFileSync(join(runDir, 'run_report.json'), JSON.stringify({
    report_schema_version: 1,
    generated_at: '2026-07-29T00:00:00.000Z',
    run: { skill: SKILL, feature: FEATURE, run_id: RUN_ID, status: 'finalized', started_at: '2026-07-28T03:41:06.650Z', finalized_at: '2026-07-28T11:45:02.553Z', provenance: { version_at_start: '0.15.53.0' }, fingerprint: 'aaaaaaaaaaaa' },
    stages: [
      { gate: 'phase_4c_compress', stage: 'phase4c', index: 0, post_completion: false, ran: false, outcome: 'not_run', attempts: [] },
      {
        gate: 'phase_5a_review_refactor', stage: 'phase5a', index: 1, post_completion: false, ran: true, outcome: 'closed',
        attempts: [
          { attempt: 1, key: 'phase5a::1', outcome: 'closed', traced: true, opened_at: null, ended_at: null, duration_ms: null, steps: { ok: 1, failed: 0, skipped: 0 }, gates: { pass: 31, fail: 3, not_yet_evaluated: 0 }, artifacts: { declared_in: 0, declared_out: 0, missing_out: 0 }, llm_calls: { total: 0, without_output: 0 } },
          { attempt: 2, key: 'phase5a::2', outcome: 'closed', traced: true, opened_at: null, ended_at: null, duration_ms: null, steps: { ok: 1, failed: 0, skipped: 0 }, gates: { pass: 17, fail: 0, not_yet_evaluated: 0 }, artifacts: { declared_in: 0, declared_out: 0, missing_out: 0 }, llm_calls: { total: 0, without_output: 0 } },
        ],
      },
    ],
    units: [],
    artifacts: [{ path: join(runDir, 'context', 'evidence.md'), declared: true, present: true, bytes: ARTIFACT_BODY.length, sha256: createHash('sha256').update(ARTIFACT_BODY).digest('hex'), directions: ['out'], missing: false, touched_by: [{ key: 'phase5a::1', direction: 'out', ts: null }] }],
    llm_calls: [],
    errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
    metrics: { stages_reserved: { value: 2, measurable: true, reason: null } },
    completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
    trace_health: { lines_total: 2, unparsable_lines: 0, write_failures: [] },
  }), 'utf8')

  // The durable record is what indexIo joins each run to; without it the run is
  // listed as `not_indexed` and contributes no metrics.
  const durable = join(root, 'runs', SKILL, FEATURE)
  mkdirSync(durable, { recursive: true })
  writeFileSync(join(durable, `${RUN_ID}.json`), JSON.stringify({
    run: { provenance: { version_at_start: '0.15.53.0' } },
    completeness: { verdict: 'pass', violations: [] },
    metrics: { stages_reserved: { value: 2, measurable: true, reason: null } },
  }), 'utf8')

  return { root, runDir }
}

const get = async (path) => {
  const response = await fetch(`${base}${path}`)
  const text = await response.text()
  return { status: response.status, text, json: () => JSON.parse(text) }
}

beforeAll(async () => {
  ({ mainRoot } = { mainRoot: seedRun().root })
  server = startServer({ mainRoot, port: 0, floor: null })
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

afterAll(() => {
  server?.close()
  if (mainRoot) rmSync(mainRoot, { recursive: true, force: true })
})

describe('GET /', () => {
  it('serves the self-contained dashboard page', async () => {
    const response = await get('/')
    expect(response.status).toBe(200)
    expect(response.text).toContain('<!doctype html>')
    expect(response.text).toContain('run')
  })

  it('pulls in no script or stylesheet from outside the page', async () => {
    const { text } = await get('/')
    expect(text).not.toMatch(/<script[^>]+src=/i)
    expect(text).not.toMatch(/<link[^>]+stylesheet/i)
  })

  it('parses — a self-contained page has no build step, so nothing else catches a syntax error', async () => {
    // This is not pedantry. A stray paren in the inline script renders a page
    // that loads, styles correctly, shows its header and footer, and is
    // completely empty below them, with no console error visible unless you
    // were already watching. That happened while building this file.
    const { text } = await get('/')
    const script = text.match(/<script>([\s\S]*?)<\/script>/)
    expect(script, 'the page must carry exactly one inline script').not.toBeNull()
    expect(() => new Function(script[1])).not.toThrow()
  })

  it('reaches the DOM through textContent only — no innerHTML path to leak markup into', async () => {
    const { text } = await get('/')
    const script = text.match(/<script>([\s\S]*?)<\/script>/)[1]
    expect(script).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/)
  })

  it('draws no run-vs-run subtraction and no time-series graphic', async () => {
    // The blunt grep the plan's verification table names. It is only meaningful
    // while nothing in the page — prose included — uses these words for another
    // purpose, which is why the source comment spells out the constraint
    // instead of naming them.
    const { text } = await get('/')
    for (const banned of [/delta/i, /sparkline/i, /trend/i, /Δ/]) {
      expect(text, `the served page must not contain ${banned}`).not.toMatch(banned)
    }
  })
})

describe('GET /api/index', () => {
  it('returns the cross-run index and the L0 view together', async () => {
    const { status, json } = await get('/api/index')
    expect(status).toBe(200)
    const body = json()
    expect(body.index.totals.runs).toBe(1)
    expect(body.l0.features[0].feature).toBe(FEATURE)
    expect(body.walk_errors).toEqual([])
  })

  it('accepts a pinned ?now= so the answer is reproducible against the CLI', async () => {
    const pinned = '2026-07-30T00:00:00.000Z'
    const first = (await get(`/api/index?now=${pinned}`)).json()
    const second = (await get(`/api/index?now=${pinned}`)).json()
    expect(first.index).toEqual(second.index)
  })
})

describe('GET /api/feature/:skill/:feature', () => {
  it('returns the feature timeline', async () => {
    const { status, json } = await get(`/api/feature/${SKILL}/${FEATURE}`)
    expect(status).toBe(200)
    expect(json().timeline.runs.map((run) => run.run_id)).toEqual([RUN_ID])
  })

  it('404s an unknown feature rather than serving an empty timeline', async () => {
    expect((await get(`/api/feature/${SKILL}/NOPE-1`)).status).toBe(404)
  })

  it('400s an unsafe segment instead of walking it', async () => {
    expect((await get('/api/feature/..%2f..%2fetc/x')).status).toBe(400)
  })
})

describe('GET /api/run/:skill/:feature/:runId', () => {
  it('renders every reserved phase, including the one that never ran', async () => {
    const { status, json } = await get(`/api/run/${SKILL}/${FEATURE}/${RUN_ID}`)
    expect(status).toBe(200)
    const body = json()
    expect(body.detail.phases.map((row) => row.stage)).toEqual(['phase4c', 'phase5a'])
    expect(body.detail.phases[0].disposition).toBe('not_run')
    expect(body.source).toBe('on_disk')
  })

  it('reads a fail-then-pass phase as recovered', async () => {
    const { detail } = (await get(`/api/run/${SKILL}/${FEATURE}/${RUN_ID}`)).json()
    const phase5a = detail.phases.find((row) => row.stage === 'phase5a')
    expect(phase5a.disposition).toBe('closed_recovered')
    expect(phase5a.disposition_label).toMatch(/recovered on attempt 2 of 2/)
  })

  it('labels each phase from the skill\'s own committed phase legend', async () => {
    const { detail } = (await get(`/api/run/${SKILL}/${FEATURE}/${RUN_ID}`)).json()
    const phase4c = detail.phases.find((row) => row.stage === 'phase4c')
    expect(phase4c.label).toBe('P4c')
    expect(phase4c.note).toMatch(/conditional/)
    // The notes are HTML fragments at their source; the server strips them so
    // every field the page renders can go through textContent.
    expect(phase4c.note).not.toMatch(/<[a-z]/i)
  })

  it('404s an unknown run', async () => {
    expect((await get(`/api/run/${SKILL}/${FEATURE}/20260101T000000Z-00000000`)).status).toBe(404)
  })
})

describe('GET /api/artifact', () => {
  const query = (path) => `/api/artifact?skill=${SKILL}&feature=${FEATURE}&run=${RUN_ID}&path=${encodeURIComponent(path)}`

  it('serves the real bytes, and its own sha of them', async () => {
    const response = await fetch(`${base}${query('context/evidence.md')}`)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe(ARTIFACT_BODY)
    expect(response.headers.get('x-artifact-sha256'))
      .toBe(createHash('sha256').update(ARTIFACT_BODY).digest('hex'))
  })

  it('accepts the absolute path the report records, not only a relative one', async () => {
    const absolute = join(mainRoot, 'output', SKILL, FEATURE, 'runs', RUN_ID, 'context', 'evidence.md')
    const response = await get(query(absolute))
    expect(response.status).toBe(200)
    expect(response.text).toBe(ARTIFACT_BODY)
  })

  it('refuses a traversal with 403, not 404 — "no such file" would hide the attempt', async () => {
    for (const attempt of ['../../../../etc/passwd', 'context/../../../../etc/passwd', '/etc/passwd']) {
      const response = await get(query(attempt))
      expect(response.status, `path ${attempt} must be refused`).toBe(403)
    }
  })

  it('404s a confined path that simply is not there', async () => {
    expect((await get(query('context/absent.md'))).status).toBe(404)
  })

  it('refuses a SYMLINK inside the run dir that points outside it', async () => {
    // The invariant most likely to regress under refactor: a string-prefix check
    // on the un-resolved path passes this, and the file served is /etc/passwd.
    const link = join(mainRoot, 'output', SKILL, FEATURE, 'runs', RUN_ID, 'context', 'escape.md')
    symlinkSync('/etc/hosts', link)
    try {
      expect((await get(query('context/escape.md'))).status).toBe(403)
    } finally {
      rmSync(link, { force: true })
    }
  })

  it('refuses an artifact over the viewer cap with 413 and names the size', async () => {
    // trace.jsonl on a long run is unbounded, and the page puts an artifact into
    // ONE text node. Refusing beats serving bytes that kill the tab.
    const big = join(mainRoot, 'output', SKILL, FEATURE, 'runs', RUN_ID, 'huge.log')
    writeFileSync(big, Buffer.alloc(8 * 1024 * 1024 + 1, 0x61))
    try {
      const response = await get(query('huge.log'))
      expect(response.status).toBe(413)
      expect(response.json().error).toBe('ARTIFACT_TOO_LARGE')
      expect(response.json().detail).toMatch(/8388609 bytes/)
    } finally {
      rmSync(big, { force: true })
    }
  })

  it('400s without the run coordinates that establish the confinement root', async () => {
    expect((await get('/api/artifact?path=context/evidence.md')).status).toBe(400)
  })
})

describe('the server is read-only', () => {
  it('refuses every mutating method with 405', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const response = await fetch(`${base}/api/index`, { method })
      expect(response.status, `${method} must be refused`).toBe(405)
    }
  })

  it('has no write route in its source at all', () => {
    // Not a runtime check: a POST handler added tomorrow would satisfy every
    // assertion above by simply not being requested. This reads the file.
    const source = readFileSync(join(TOOL_ROOT, 'server.mjs'), 'utf8')
    const handlers = source.match(/^(?!\s*\/\/).*['"`](POST|PUT|DELETE|PATCH)['"`]/gm) ?? []
    // The only permitted mentions are inside the 405 refusal list.
    for (const line of handlers) expect(line).toMatch(/MUTATING_METHODS/)
  })

  it('imports no LLM client anywhere under tools/run-dashboard', () => {
    const sources = ['server.mjs', 'skillRegistry.mjs'].map((name) => readFileSync(join(TOOL_ROOT, name), 'utf8'))
    for (const source of sources) {
      expect(source).not.toMatch(/anthropic|openai|@anthropic-ai|runSubagent|spawnAgent/i)
    }
  })
})

// The riskiest logic in server.mjs: which of four things you are looking at.
// Only `on_disk` was covered, and the recompute branches are what run against a
// live, half-written directory.
describe('which report you are looking at', () => {
  const RUN2 = '20260728T050000Z-beefcafe'
  const runDir2 = () => join(mainRoot, 'output', SKILL, FEATURE, 'runs', RUN2)
  const detailFor = async (runId) => (await get(`/api/run/${SKILL}/${FEATURE}/${runId}`)).json()

  beforeEach(() => {
    mkdirSync(runDir2(), { recursive: true })
    writeFileSync(join(runDir2(), 'run.json'), JSON.stringify({ run_id: RUN2, version_at_start: '0.15.53.0' }), 'utf8')
  })
  afterEach(() => rmSync(runDir2(), { recursive: true, force: true }))

  it('recomputes when no report has been written yet, and says so', async () => {
    const body = await detailFor(RUN2)
    expect(body.source).toBe('recomputed_absent')
    // The pipeline came from the registry, so every reserved phase is present
    // even though this run traced nothing at all.
    expect(body.detail.phases).toHaveLength(14)
    expect(body.detail.phases.every((row) => row.disposition === 'not_run')).toBe(true)
  })

  it('recomputes when the trace is newer than the report, and does NOT call it committed', async () => {
    writeFileSync(join(runDir2(), 'run_report.json'), JSON.stringify({ run: {}, stages: [] }), 'utf8')
    // A trace written after the report is the definition of stale.
    writeFileSync(join(runDir2(), 'trace.jsonl'), '{"kind":"stage"}\n', 'utf8')
    const future = Date.now() / 1000 + 60
    utimesSync(join(runDir2(), 'trace.jsonl'), future, future)

    expect((await detailFor(RUN2)).source).toBe('recomputed_stale')
  })

  it('recomputes an unparsable report under its own label, not as an absent one', async () => {
    writeFileSync(join(runDir2(), 'run_report.json'), '{ this is not json', 'utf8')
    expect((await detailFor(RUN2)).source).toBe('recomputed_unparsable_report')
  })

  it('serves a committed report as on_disk when the trace is older', async () => {
    expect((await detailFor(RUN_ID)).source).toBe('on_disk')
  })

  // End to end over a REAL directory, because this is the failure the whole
  // layer exists to remove and it was invisible at exactly this level: before
  // the fix, a truncated run.json recomputed to `in_progress` /
  // `not_yet_evaluated` / no violations, which is byte-identical to what a run
  // that never started produces — and the page painted it as unremarkably
  // mid-flight.
  it('serves a damaged run.json as unknown-and-judged, not as a quiet mid-flight run', async () => {
    writeFileSync(join(runDir2(), 'run.json'), '{"run_id": "20260728T050000Z-bee', 'utf8')
    const { detail } = await detailFor(RUN2)

    expect(detail.run.status).toBe('unknown')
    expect(detail.run.state_read_failure.reason).toContain('not parsable JSON')
    expect(detail.headline.run_state_readable).toBe(false)
    expect(detail.completeness.verdict).toBe('fail')
    expect(detail.completeness.violations.map((row) => row.type)).toContain('run_state_unreadable')
  })

  it('leaves an absent run.json on the ordinary scale, so the two stay distinguishable', async () => {
    rmSync(join(runDir2(), 'run.json'))
    const { detail } = await detailFor(RUN2)

    expect(detail.run.status).not.toBe('unknown')
    expect(detail.run.state_read_failure).toBeNull()
    expect(detail.headline.run_state_readable).toBe(true)
  })

  it('warns when no pipeline is registered, because reserved phases then vanish silently', async () => {
    // qa-browser-test has no registry entry, so a recomputed report has no
    // oracle for "which phases should exist" — L2 would show only what ran and
    // look complete.
    const other = join(mainRoot, 'output', 'qa-browser-test', FEATURE, 'runs', RUN2)
    mkdirSync(other, { recursive: true })
    writeFileSync(join(other, 'run.json'), '{}', 'utf8')

    const body = (await get(`/api/run/qa-browser-test/${FEATURE}/${RUN2}`)).json()
    expect(body.source).toBe('recomputed_absent')
    expect(body.notice).toMatch(/no pipeline is registered/)
    expect(body.detail.phases).toEqual([])
    rmSync(join(mainRoot, 'output', 'qa-browser-test'), { recursive: true, force: true })
  })
})

describe('parseArgs', () => {
  it('defaults to 4317 with no arguments', () => {
    expect(parseArgs([])).toEqual({ port: 4317, mainRoot: '', floor: '' })
  })

  it('refuses a value-taking flag that ate the next flag', () => {
    // Without this, `--port --floor` listens on a port named '--floor', which
    // Number()s to NaN and binds somewhere nobody asked for.
    expect(parseArgs(['--port', '--floor']).error).toMatch(/--port needs a value/)
    expect(parseArgs(['--main-root']).error).toMatch(/end of arguments/)
  })

  it('refuses a port that is not a valid port', () => {
    for (const bad of ['abc', '-1', '70000', '80.5']) {
      expect(parseArgs(['--port', bad]).error, `port ${bad}`).toMatch(/--port must be an integer/)
    }
  })

  it('accepts 0, which asks the OS for a free port', () => {
    expect(parseArgs(['--port', '0']).port).toBe(0)
  })
})

describe('skillProfile', () => {
  it('carries the orchestrator pipeline and its 14-phase legend', () => {
    const profile = skillProfile('qa-plan-orchestrator')
    expect(profile.pipeline).toHaveLength(14)
    expect(profile.phaseNotes.phase_4c_compress.label).toBe('P4c')
  })

  it('answers empty defaults for an unregistered skill, so it still renders', () => {
    expect(skillProfile('qa-browser-test')).toEqual({ pipeline: [], phaseNotes: {} })
  })

  it('answers empty defaults for a prototype key rather than a function off Object', () => {
    // The skill name arrives from a filesystem walk. `REGISTRY['constructor']`
    // on a bare index returns a function, and `.pipeline` on it is undefined —
    // which then throws two frames down inside a route handler.
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(skillProfile(key), key).toEqual({ pipeline: [], phaseNotes: {} })
    }
  })
})

describe('the server is localhost-only', () => {
  // `fetch` treats Host as a forbidden header and silently drops it, so a
  // fetch-based test would assert nothing. Raw http.request actually sets it.
  const withHost = (host) => new Promise((resolve, reject) => {
    const request = httpRequest(
      { host: '127.0.0.1', port: server.address().port, path: '/api/index', method: 'GET', headers: { Host: host } },
      (response) => {
        let body = ''
        response.on('data', (chunk) => { body += chunk })
        response.on('end', () => resolve({ status: response.statusCode, body }))
      },
    )
    request.on('error', reject)
    request.end()
  })

  it('refuses a non-loopback Host header — binding 127.0.0.1 does not stop DNS rebinding', async () => {
    // Binding loopback stops a remote client CONNECTING. It does not stop a
    // hostile page resolving its own hostname to 127.0.0.1 and having the
    // victim's browser fetch run artifacts on its behalf.
    const response = await withHost('evil.example.com')
    expect(response.status).toBe(403)
    expect(JSON.parse(response.body).error).toBe('NON_LOOPBACK_HOST')
  })

  it('allows the loopback names a real local client sends', async () => {
    for (const host of ['localhost:4317', '127.0.0.1:9999', 'localhost', '[::1]:4317']) {
      expect((await withHost(host)).status, `Host ${host}`).toBe(200)
    }
  })
})

describe('unknown routes', () => {
  it('404s a path that matches nothing, naming the path', async () => {
    const { status, json } = await get('/api/nope')
    expect(status).toBe(404)
    expect(json()).toEqual({ error: 'NO_SUCH_ROUTE', detail: '/api/nope' })
  })

  it('serves the page for HEAD as well as GET — HEAD is not a mutation', async () => {
    const response = await fetch(`${base}/api/index`, { method: 'HEAD' })
    expect(response.status).toBe(200)
  })
})

describe('the CLI entry point', () => {
  it('boots, serves L0 and exits cleanly — proving the main guard fires', () => {
    const probe = `
      const { spawn } = await import('node:child_process')
      const child = spawn(process.execPath, ['${join(TOOL_ROOT, 'server.mjs')}', '--port', '0', '--main-root', ${JSON.stringify(mainRoot)}],
        { stdio: ['ignore', 'pipe', 'pipe'] })
      const port = await new Promise((resolve, reject) => {
        let buffered = ''
        child.stdout.on('data', (chunk) => {
          buffered += chunk
          const match = buffered.match(/http:\\/\\/127\\.0\\.0\\.1:(\\d+)/)
          if (match) resolve(Number(match[1]))
        })
        child.on('exit', (code) => reject(new Error('exited early: ' + code)))
        setTimeout(() => reject(new Error('no listen line within 10s')), 10000)
      })
      const body = await (await fetch('http://127.0.0.1:' + port + '/api/index')).json()
      child.kill('SIGTERM')
      console.log(JSON.stringify({ runs: body.index.totals.runs }))
    `
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 25000 })
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout.trim()).runs).toBe(1)
  })

  it('exits 2 on an unknown flag rather than booting on a misread port', () => {
    const result = spawnSync(process.execPath, [join(TOOL_ROOT, 'server.mjs'), '--nope'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/Unknown option/)
  })
})

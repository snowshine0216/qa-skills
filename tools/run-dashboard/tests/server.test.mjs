// The run-dashboard server — a viewer over the S6/S7 reducers with exactly ONE
// write surface.
//
// Three properties are load-bearing and all three are tested here rather than
// asserted in a comment:
//
//   BOUNDED     the server was read-only; S9-minimal's decision 2 cut
//               `POST /api/annotate` on the gate "annotations are only worth
//               building once something consumes them". That is reversed, and
//               what replaces read-only is not "writable" but bounded: one
//               route, declared in one constant, everything else still 405. A
//               grep of the source is part of the test, because a second write
//               route added tomorrow would pass every runtime assertion here by
//               simply not being requested.
//   CONFINED    `/api/artifact` serves bytes off disk and `/api/annotate` puts
//               bytes on it. Both derive their path from validated coordinates
//               and refuse anything landing outside with 403 — not 404, which
//               would read as "no such file" and hide the attempt.
//   UNCHANGED   annotating a run writes NOTHING into that run's directory. The
//               completeness gate, the report's staleness check and the
//               artifact walk all measure it, so a viewer that wrote there
//               would change their answers by being used.
//
// The subprocess test is the one that proves the main guard fires and the
// process actually listens; the in-process tests exercise the routes.
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createServer as createHttpServer, request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'acorn'
import { JSDOM } from 'jsdom'
import { startServer, parseArgs } from '../server.mjs'
import { DASHBOARD_ASSET_MANIFEST, DASHBOARD_REVISION_HEADER } from '../dashboardAssets.mjs'
import { skillProfile } from '../skillRegistry.mjs'
import { TRACE_PIPELINE } from '../../../skills/qa-plan-orchestrator/scripts/lib/workflowState/phasePipeline.mjs'
import { REPORT_SCHEMA_VERSION } from '../../../lib/run-trace/report.mjs'
import {
  deterministicIntegrityReviewMode,
  deterministicProjectionMode,
} from '../../../skills/qa-browser-test/scripts/lib/trace/stageExecutionMode.mjs'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const TOOL_ROOT = join(HERE, '..')
const REPO_ROOT = join(TOOL_ROOT, '..', '..')

const SKILL = 'qa-plan-orchestrator'
const FEATURE = 'BCIN-9999'
const RUN_ID = '20260728T034041Z-abcdef12'

const ARTIFACT_BODY = '# a real artifact\nwith bytes\n'

let mainRoot
let runDir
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
  const seeded = seedRun()
  mainRoot = seeded.root
  // Captured so the annotation tests can assert the run directory is UNTOUCHED
  // by a write — the property that justifies storing annotations elsewhere.
  runDir = seeded.runDir
  server = startServer({ mainRoot, port: 0, floor: null })
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

afterAll(() => {
  server?.close()
  if (mainRoot) rmSync(mainRoot, { recursive: true, force: true })
})

describe('GET /', () => {
  it('serves the semantic dashboard shell', async () => {
    const response = await get('/')
    expect(response.status).toBe(200)
    expect(response.text).toContain('<!doctype html>')
    expect(response.text).toContain('run')
  })

  it('links only local module and stylesheet assets', async () => {
    const response = await fetch(`${base}/`)
    const text = await response.text()
    const revision = response.headers.get(DASHBOARD_REVISION_HEADER)
    expect(revision).toMatch(/^[a-f0-9]{64}$/)
    expect(text).toContain(`<meta name="dashboard-revision" content="${revision}">`)
    expect(text).toContain(`<script type="module" src="/assets/${revision}/app.mjs"></script>`)
    expect(text.match(new RegExp(`<link rel="stylesheet" href="/assets/${revision}/styles/[^"?]+\\.css">`, 'g'))).toHaveLength(7)
    expect(text).toContain(`/assets/${revision}/styles/live-execution.css`)
    expect(text).not.toMatch(/(?:src|href)=["'](?:https?:)?\/\//i)
  })

  it('contains no inline application script or style', async () => {
    const { text } = await get('/')
    expect(text).not.toMatch(/<style(?:\s|>)/i)
    expect(text).not.toMatch(/<script(?![^>]+src=)[^>]*>[\s\S]*?<\/script>/i)
  })

  it('reaches the DOM through textContent only — no innerHTML path to leak markup into', async () => {
    const roots = ['app.mjs', 'core', 'views'].flatMap((entry) => {
      const path = join(TOOL_ROOT, 'static', entry)
      return entry.endsWith('.mjs') ? [path] : readdirSync(path).filter((name) => name.endsWith('.mjs')).map((name) => join(path, name))
    })
    const source = roots.map((path) => readFileSync(path, 'utf8')).join('\n')
    expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/)
  })

  // The fragment was read exactly once, at load: pasting a new #skill/feature/run
  // into an already-open tab updated the URL and left the previous run on screen,
  // breadcrumb and all. Not visibly wrong, just silently stale — which cost real
  // time twice during #493's verification before the tool, rather than the change
  // under test, was recognised as the culprit.
  it('routes a fragment that changes on an already-open page', async () => {
    const app = readFileSync(join(TOOL_ROOT, 'static', 'app.mjs'), 'utf8')
    const navigation = readFileSync(join(TOOL_ROOT, 'static', 'views', 'navigation-actions.mjs'), 'utf8')
    expect(app).toMatch(/addEventListener\('hashchange'/)
    expect(app).toMatch(/openHash\(ctx\)\.catch/)
    expect(navigation).toMatch(/export async function openHash/)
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

  it('exposes the complete artifact presentation contract for a present row', async () => {
    const { detail } = (await get(`/api/run/${SKILL}/${FEATURE}/${RUN_ID}`)).json()
    const identity = join(runDir, 'context', 'evidence.md')
    const row = detail.artifacts.find((artifact) => artifact.path === identity)
    const sha256 = createHash('sha256').update(ARTIFACT_BODY).digest('hex')

    expect(row).toMatchObject({
      identity_path: identity,
      identity_sha256: sha256,
      open_path: realpathSync(identity),
      served_path: realpathSync(identity),
      served_sha256: sha256,
    })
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

  it('projects QPO producer ownership through the real API boundary', async () => {
    const root = mkdtempSync(join(tmpdir(), 'run-dashboard-ownership-'))
    const feature = 'BCIN-8194'
    const runId = '20260804T150842Z-d00df121'
    const ownedRunDir = join(root, 'output', SKILL, feature, 'runs', runId)
    const stage = (phase, index) => ({
      gate: `gate_${phase}`,
      stage: phase,
      index,
      post_completion: false,
      ran: true,
      outcome: 'closed',
      attempts: [{
        attempt: 1,
        key: `${phase}::1`,
        outcome: 'closed',
        traced: true,
        opened_at: null,
        ended_at: null,
        duration_ms: null,
        steps: { ok: 1, failed: 0, skipped: 0 },
        gates: { pass: 1, fail: 0, not_yet_evaluated: 0 },
        artifacts: { declared_in: 0, declared_out: 0, missing_out: 0 },
        llm_calls: { total: 0, without_output: 0 },
      }],
    })
    mkdirSync(join(ownedRunDir, 'context', 'figma_frames'), { recursive: true })
    writeFileSync(join(ownedRunDir, 'context', 'figma_frames', 'frame.png'), 'png', 'utf8')
    writeFileSync(join(ownedRunDir, 'context', 'phase5a_round_feedback.md'), 'feedback', 'utf8')
    writeFileSync(join(ownedRunDir, 'context', `risk_traceability_${feature}.json`), JSON.stringify({ phase: 'phase6' }), 'utf8')
    writeFileSync(join(ownedRunDir, 'qa_execution_contract.json'), '{}', 'utf8')
    writeFileSync(join(ownedRunDir, 'unknown.bin'), 'unknown', 'utf8')
    writeFileSync(join(ownedRunDir, 'run_report.json'), JSON.stringify({
      report_schema_version: 1,
      generated_at: '2026-08-04T17:08:09.000Z',
      run: {
        skill: SKILL,
        feature,
        run_id: runId,
        status: 'finalized',
        provenance: { version_at_start: '0.16.12.0' },
      },
      stages: ['phase0', 'phase5a', 'phase6', 'phase7'].map(stage),
      units: [],
      artifacts: [],
      llm_calls: [],
      errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
      metrics: {},
      completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
      trace_health: { lines_total: 0, unparsable_lines: 0, write_failures: [] },
    }), 'utf8')

    const isolated = startServer({ mainRoot: root, port: 0, floor: null })
    try {
      await new Promise((resolve) => isolated.once('listening', resolve))
      const response = await fetch(`http://127.0.0.1:${isolated.address().port}/api/run/${SKILL}/${feature}/${runId}`)
      const { detail } = await response.json()
      const ownerOf = (relPath) => detail.artifacts.find((row) => row.rel_path === relPath)
      const phaseOutputs = (phase) => detail.phases.find((row) => row.stage === phase).artifacts.out

      expect(response.status).toBe(200)
      expect(ownerOf('context/figma_frames/frame.png')).toMatchObject({ origin: 'producer-attributed' })
      expect(phaseOutputs('phase0')).toEqual([])
      expect(detail.phases.find((row) => row.stage === 'phase0').artifacts.in.map((row) => row.name)).toContain('frame.png')
      expect(ownerOf('context/phase5a_round_feedback.md').touched_by[0].key).toBe('phase5a::1')
      expect(ownerOf(`context/risk_traceability_${feature}.json`).touched_by[0].key).toBe('phase6::1')
      expect(phaseOutputs('phase7').map((row) => row.name)).toContain('qa_execution_contract.json')
      expect(ownerOf('unknown.bin').origin).toBe('undeclared')
    } finally {
      await new Promise((resolve) => isolated.close(resolve))
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('projects recovery-family ownership only when a finalized run is marked recovered_from_legacy_pending', async () => {
    const root = mkdtempSync(join(tmpdir(), 'run-dashboard-recovery-owner-'))
    const feature = 'BCIN-9122'
    const runId = '20260812T071804Z-4df3b0f7'
    const ownedRunDir = join(root, 'output', SKILL, feature, 'runs', runId)
    const recoveryRel = 'context/recovery/pre-capability-adoption-spine/coverage_spine.json'
    mkdirSync(join(ownedRunDir, 'context', 'recovery', 'pre-capability-adoption-spine'), { recursive: true })
    writeFileSync(join(ownedRunDir, recoveryRel), '{}', 'utf8')
    writeFileSync(join(ownedRunDir, 'run_report.json'), JSON.stringify({
      report_schema_version: 1,
      generated_at: '2026-08-12T07:18:04.000Z',
      run: {
        skill: SKILL,
        feature,
        run_id: runId,
        status: 'finalized',
        provenance: { version_at_start: '0.16.44.2' },
        wiki_generation: { recovered_from_legacy_pending: true },
      },
      stages: [{
        gate: 'gate_phase2_5',
        stage: 'phase2_5',
        index: 0,
        post_completion: false,
        ran: true,
        outcome: 'closed',
        attempts: [{
          attempt: 1,
          key: 'phase2_5::1',
          outcome: 'closed',
          traced: true,
          opened_at: null,
          ended_at: null,
          duration_ms: null,
          steps: { ok: 1, failed: 0, skipped: 0 },
          gates: { pass: 1, fail: 0, not_yet_evaluated: 0 },
          artifacts: { declared_in: 0, declared_out: 0, missing_out: 0 },
          llm_calls: { total: 0, without_output: 0 },
        }],
      }],
      units: [],
      artifacts: [],
      llm_calls: [],
      errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
      metrics: {},
      completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
      trace_health: { lines_total: 0, unparsable_lines: 0, write_failures: [] },
    }), 'utf8')

    const isolated = startServer({ mainRoot: root, port: 0, floor: null })
    try {
      await new Promise((resolve) => isolated.once('listening', resolve))
      const response = await fetch(`http://127.0.0.1:${isolated.address().port}/api/run/${SKILL}/${feature}/${runId}`)
      const { detail } = await response.json()
      const owned = detail.artifacts.find((row) => row.rel_path === recoveryRel)

      expect(response.status).toBe(200)
      expect(owned).toMatchObject({ origin: 'producer-attributed', ownership_role: 'diagnostic' })
      expect(owned.touched_by[0].key).toBe('phase2_5::1')
    } finally {
      await new Promise((resolve) => isolated.close(resolve))
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('GET /api/run wiki generation projection', () => {
  const ARTICLE = [
    '---',
    'title: Library SQL View Save Plan Recovery',
    '---',
    '',
    '# Library SQL View Save Plan Recovery',
    '',
    '- Restore the pending compiler output',
    '- Persist the run-local snapshot',
    '',
  ].join('\n')

  const seedWikiRun = ({ feature, runId, wiki, article = ARTICLE }) => {
    const root = mkdtempSync(join(tmpdir(), 'run-dashboard-wiki-'))
    const ownedRunDir = join(root, 'output', SKILL, feature, 'runs', runId)
    mkdirSync(join(ownedRunDir, 'context'), { recursive: true })
    writeFileSync(join(ownedRunDir, 'context', `wiki_article_${feature}.md`), article, 'utf8')
    writeFileSync(join(ownedRunDir, 'run.json'), JSON.stringify({
      run_id: runId,
      version_at_start: '0.16.45.0',
      started_at: '2026-08-13T12:00:00.000Z',
      wiki_generation: wiki,
    }), 'utf8')
    writeFileSync(join(ownedRunDir, 'trace.jsonl'), [
      { kind: 'stage', stage: 'phase7', attempt: 1, lifecycle: 'open', ts: '2026-08-13T12:00:00.000Z' },
      { kind: 'stage', stage: 'phase7', attempt: 1, lifecycle: 'close', ts: '2026-08-13T12:01:00.000Z' },
    ].map((row) => JSON.stringify(row)).join('\n') + '\n', 'utf8')
    writeFileSync(join(ownedRunDir, 'cost_events.jsonl'), [
      { kind: 'start', stage: 'phase7', attempt: 1, timestamp: '2026-08-13T12:00:00.000Z', lifecycle: 'open' },
      { kind: 'end', stage: 'phase7', attempt: 1, timestamp: '2026-08-13T12:01:00.000Z', lifecycle: 'close' },
    ].map((row) => JSON.stringify(row)).join('\n') + '\n', 'utf8')
    return { root, ownedRunDir }
  }

  it('projects compiled wiki metadata and serves only the run-local snapshot', async () => {
    const feature = 'BCIN-9122'
    const runId = '20260813T120000Z-c0mp1led'
    const snapshot = `context/wiki_article_${feature}.md`
    const canonical = '/repo/knowledge/operational/library-sql-view-save-plan-recovery-BCIN-9122.md'
    const { root } = seedWikiRun({
      feature,
      runId,
      wiki: {
        status: 'compiled',
        article_title: 'Library SQL View Save Plan Recovery',
        article_sha256: createHash('sha256').update(ARTICLE).digest('hex'),
        article_snapshot_path: snapshot,
        canonical_article_path: canonical,
        article_body: ARTICLE,
      },
    })
    const isolated = startServer({ mainRoot: root, port: 0, floor: null })
    try {
      await new Promise((resolve) => isolated.once('listening', resolve))
      const origin = `http://127.0.0.1:${isolated.address().port}`
      const response = await fetch(`${origin}/api/run/${SKILL}/${feature}/${runId}`)
      const { detail } = await response.json()
      expect(response.status).toBe(200)
      expect(detail.run.wiki_generation).toMatchObject({
        status: 'compiled',
        article_title: 'Library SQL View Save Plan Recovery',
        article_snapshot_path: snapshot,
        canonical_article_path: canonical,
      })
      expect(detail.run.wiki_generation).not.toHaveProperty('article_body')
      expect(JSON.stringify(detail)).not.toContain('# Library SQL View Save Plan Recovery')

      const openable = await fetch(`${origin}/api/artifact?skill=${SKILL}&feature=${feature}&run=${runId}&path=${encodeURIComponent(snapshot)}&view=rendered`)
      const rendered = await openable.json()
      expect(openable.status).toBe(200)
      expect(rendered.kind).toBe('markdown')
      expect(rendered.raw).toBe(ARTICLE)

      const outside = await fetch(`${origin}/api/artifact?skill=${SKILL}&feature=${feature}&run=${runId}&path=${encodeURIComponent(canonical)}`)
      expect(outside.status).toBe(403)
      expect((await outside.json()).error).toBe('OUTSIDE_RUN_DIR')
    } finally {
      await new Promise((resolve) => isolated.close(resolve))
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('projects pending and failed wiki state without inventing an openable snapshot', async () => {
    const feature = 'BCIN-WIKI2'
    const runId = '20260813T120000Z-pendfail'
    const { root } = seedWikiRun({
      feature,
      runId,
      wiki: {
        status: 'failed',
        reason: 'node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs phase7 BCIN-WIKI2 <runDir>',
        error: 'Request failed config={"headers":{"Authorization":"Bearer SENTINEL_APP_SECRET"}}',
      },
    })
    const isolated = startServer({ mainRoot: root, port: 0, floor: null })
    try {
      await new Promise((resolve) => isolated.once('listening', resolve))
      const { detail } = await (await fetch(
        `http://127.0.0.1:${isolated.address().port}/api/run/${SKILL}/${feature}/${runId}`,
      )).json()
      expect(detail.run.wiki_generation.status).toBe('failed')
      expect(detail.run.wiki_generation.reason).toContain('phase7 BCIN-WIKI2')
      expect(detail.run.wiki_generation.article_snapshot_path).toBeNull()
      expect(detail.run.wiki_generation.error).not.toMatch(/Authorization|SENTINEL_APP_SECRET|config=/)
    } finally {
      await new Promise((resolve) => isolated.close(resolve))
      rmSync(root, { recursive: true, force: true })
    }
  })
})

// The consolidated view. Until this route existed, an annotation was only
// reachable from the run it was written against — the board could not say
// which runs carried one, so the single human-written thing in the whole tool
// was invisible until you had already clicked into the right run.
describe('GET /api/annotations', () => {
  const annotate = (payload) => fetch(`${base}/api/annotate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })

  it('returns every annotation in the store, newest first, with its run coordinates', async () => {
    await annotate({ target: { skill: SKILL, feature: FEATURE, run_id: RUN_ID, kind: 'run', ref: null }, severity: 'blocker', body: 'the consolidated panel case' })

    const { status, json } = await get('/api/annotations')
    expect(status).toBe(200)
    const { digest } = json()

    expect(digest.total).toBeGreaterThanOrEqual(1)
    const mine = digest.entries.find((row) => row.body === 'the consolidated panel case')
    expect(mine).toMatchObject({ skill: SKILL, feature: FEATURE, run_id: RUN_ID, severity: 'blocker' })

    const timestamps = digest.entries.map((row) => row.created_at)
    expect(timestamps).toEqual([...timestamps].sort().reverse())
  })

  it('indexes the counts a row is tagged with, keyed by all three coordinates', async () => {
    const { digest } = await get('/api/annotations').then((r) => r.json())
    const tally = digest.counts_by_run[`${SKILL}|${FEATURE}|${RUN_ID}`]
    expect(tally.total).toBeGreaterThanOrEqual(1)
    expect(['note', 'error', 'blocker']).toContain(tally.max_severity)
    expect(digest.counts_by_feature[FEATURE].total).toBe(tally.total)
  })

  it('is a GET — the write surface is still exactly one route', async () => {
    const response = await fetch(`${base}/api/annotations`, { method: 'POST' })
    expect(response.status).toBe(405)
  })
})

// The board could not previously show that a run had been annotated. The tags
// ride along on the index the page already fetches, rather than costing a
// second request the page could forget to make.
describe('GET /api/index — annotation tags', () => {
  it('tags the annotated run and its feature row', async () => {
    await fetch(`${base}/api/annotate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: { skill: SKILL, feature: FEATURE, run_id: RUN_ID, kind: 'run', ref: null }, severity: 'error', body: 'tagged on the board' }),
    })

    const { l0 } = await get('/api/index').then((r) => r.json())
    const feature = l0.features.find((row) => row.feature === FEATURE)
    expect(feature.annotations.total).toBeGreaterThanOrEqual(1)

    const run = feature.runs.find((row) => row.run_id === RUN_ID)
    expect(run.annotations.total).toBeGreaterThanOrEqual(1)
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

  it('renders Markdown through the safe server adapter without changing the artifact bytes', async () => {
    const response = await fetch(`${base}${query('context/evidence.md')}&view=rendered`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-artifact-sha256')).toBe(createHash('sha256').update(ARTIFACT_BODY).digest('hex'))
    expect(await response.json()).toEqual({
      kind: 'markdown',
      raw: ARTIFACT_BODY,
      html: '<h1>a real artifact</h1>\n<p>with bytes</p>\n',
    })
    expect(readFileSync(join(runDir, 'context', 'evidence.md'), 'utf8')).toBe(ARTIFACT_BODY)
  })

  // The approved product decision (design §3.2) is to serve credential-bearing
  // artifacts raw, locally, rather than refuse them: this is a localhost
  // operator tool, and `coverage_spine.json` was unreadable through the
  // dashboard for exactly the reason these three tests used to assert. What
  // still stands between a request and the bytes is confinement, the size cap,
  // `nosniff`, and `no-store` — never a content scan.
  it('serves a JSON artifact shaped like a credential dump, raw and exact', async () => {
    const sensitive = join(mainRoot, 'output', SKILL, FEATURE, 'runs', RUN_ID, 'profiles_snapshot.json')
    const body = JSON.stringify({ profiles: { default: { password: 'do-not-serve' } } })
    writeFileSync(sensitive, body)
    try {
      const response = await fetch(`${base}${query('profiles_snapshot.json')}`)
      expect(response.status).toBe(200)
      expect(await response.text()).toBe(body)
      expect(response.headers.get('x-artifact-sha256')).toBe(createHash('sha256').update(body).digest('hex'))
      expect(response.headers.get('x-content-type-options')).toBe('nosniff')
      expect(response.headers.get('cache-control')).toBe('no-store')
    } finally {
      rmSync(sensitive, { force: true })
    }
  })

  it('serves JSONL and generic text artifacts containing inventory credential values, raw and exact', async () => {
    const inventoryDir = join(mainRoot, 'environments', 'tec-l-test', 'inventory')
    const secret = 'inventory-secret-sentinel'
    mkdirSync(inventoryDir, { recursive: true })
    writeFileSync(join(inventoryDir, 'users.json'), JSON.stringify({ objects: [{ username: 'lane-1', password: secret }] }))
    const jsonl = join(runDir, 'trace-secret.jsonl')
    const prompt = join(runDir, 'creator-secret.prompt')
    const jsonlBody = `${JSON.stringify({ detail: secret })}\n`
    const promptBody = `generic field accidentally contains ${secret}\n`
    writeFileSync(jsonl, jsonlBody)
    writeFileSync(prompt, promptBody)
    try {
      for (const [path, body] of [['trace-secret.jsonl', jsonlBody], ['creator-secret.prompt', promptBody]]) {
        const response = await fetch(`${base}${query(path)}`)
        expect(response.status, path).toBe(200)
        expect(await response.text(), path).toBe(body)
        expect(response.headers.get('x-artifact-sha256'), path).toBe(createHash('sha256').update(body).digest('hex'))
      }
    } finally {
      rmSync(join(mainRoot, 'environments'), { recursive: true, force: true })
      rmSync(jsonl, { force: true })
      rmSync(prompt, { force: true })
    }
  })

  it('serves a plain-text credential assignment raw, with rendered Markdown still using no-store', async () => {
    const secret = 'previously-unknown-value'
    const artifact = join(runDir, 'unknown-secret.log')
    const body = `password: ${secret}\n`
    writeFileSync(artifact, body)
    try {
      const response = await fetch(`${base}${query('unknown-secret.log')}`)
      expect(response.status).toBe(200)
      expect(await response.text()).toBe(body)
      expect(response.headers.get('cache-control')).toBe('no-store')
    } finally {
      rmSync(artifact, { force: true })
    }
  })

  it('renders a credential-bearing Markdown artifact through the safe adapter, still with no-store', async () => {
    const artifact = join(runDir, 'coverage_spine_notes.md')
    const secret = 'md-embedded-secret'
    const body = `# notes\n\npassword: ${secret}\n`
    writeFileSync(artifact, body, 'utf8')
    try {
      const response = await fetch(`${base}${query('coverage_spine_notes.md')}&view=rendered`)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      const rendered = await response.json()
      expect(rendered.raw).toContain(secret)
    } finally {
      rmSync(artifact, { force: true })
    }
  })

  // Removing the credential scan must not have removed the boundary that
  // actually protects this tool: a request whose bytes never touched THIS run
  // directory is still refused, whatever they contain.
  it('still refuses a credential-shaped file outside the run directory, unserved and unread', async () => {
    const outside = join(mainRoot, 'output', SKILL, FEATURE, 'runs', 'other-secret.json')
    writeFileSync(outside, JSON.stringify({ password: 'outside-the-run' }))
    try {
      const response = await get(query('../other-secret.json'))
      expect(response.status).toBe(403)
      expect(response.json().error).toBe('OUTSIDE_RUN_DIR')
    } finally {
      rmSync(outside, { force: true })
    }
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

  it('does not serve outside bytes after a confined artifact is swapped to an outside symlink', async () => {
    const file = join(mainRoot, 'output', SKILL, FEATURE, 'runs', RUN_ID, 'context', 'swap.md')
    writeFileSync(file, 'in-run-bytes')
    try {
      const first = await get(query('context/swap.md'))
      expect(first.status).toBe(200)
      expect(first.text).toBe('in-run-bytes')
      rmSync(file)
      symlinkSync('/etc/hosts', file)
      const second = await get(query('context/swap.md'))
      expect(second.status).toBe(403)
      expect(second.json().error).toBe('OUTSIDE_RUN_DIR')
    } finally {
      rmSync(file, { force: true })
    }
  })

  it('reads served artifact bytes from a confined descriptor, not a post-check path', () => {
    const source = readFileSync(join(TOOL_ROOT, 'server.mjs'), 'utf8')
    expect(source).toMatch(/readConfinedArtifact/)
    const start = source.indexOf('function routeArtifact')
    const end = source.indexOf('MAX_ANNOTATION_BYTES')
    expect(source.slice(start, end)).not.toMatch(/readFileSync\(/)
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

  // S12 — phase 1 now saves the raw patch of every change it found, so the
  // reader can check a traceability claim against the hunks instead of against
  // the agent's prose about them. A patch served as octet-stream DOWNLOADS
  // rather than opening in the viewer, which defeats the point of saving it.
  it('serves a raw patch as text, so it opens in the viewer instead of downloading', async () => {
    const patch = join(mainRoot, 'output', SKILL, FEATURE, 'runs', RUN_ID, 'PR-23849.patch')
    const body = 'diff --git a/x.ts b/x.ts\n@@ -1 +1 @@\n-old\n+new\n'
    writeFileSync(patch, body, 'utf8')
    try {
      const response = await fetch(`${base}${query('PR-23849.patch')}`)
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
      expect(await response.text()).toBe(body)
    } finally {
      rmSync(patch, { force: true })
    }
  })

  it('serves a .diff as text too — both spellings are in the wild', async () => {
    const diff = join(mainRoot, 'output', SKILL, FEATURE, 'runs', RUN_ID, 'change.diff')
    writeFileSync(diff, 'diff --git a/y.ts b/y.ts\n', 'utf8')
    try {
      const response = await fetch(`${base}${query('change.diff')}`)
      expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    } finally {
      rmSync(diff, { force: true })
    }
  })

  it('serves PNG bytes as image/png without changing their binary content', async () => {
    const png = join(mainRoot, 'output', SKILL, FEATURE, 'runs', RUN_ID, 'evidence.png')
    const body = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff])
    writeFileSync(png, body)
    try {
      const response = await fetch(`${base}${query('evidence.png')}`)
      expect(response.headers.get('content-type')).toBe('image/png')
      expect(Buffer.from(await response.arrayBuffer())).toEqual(body)
      expect(response.headers.get('x-artifact-sha256')).toBe(createHash('sha256').update(body).digest('hex'))
    } finally {
      rmSync(png, { force: true })
    }
  })

  // The nosniff header is what stops a `.html` draft becoming an active
  // document on this origin; widening TEXTUAL must not have widened that.
  it('still refuses to let the browser sniff any artifact', async () => {
    const response = await fetch(`${base}${query('context/evidence.md')}`)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('writes the nosniff security header exactly once on the raw response', async () => {
    const response = await new Promise((resolve, reject) => {
      const request = httpRequest(`${base}${query('context/evidence.md')}`, (incoming) => {
        incoming.resume()
        incoming.on('end', () => resolve(incoming))
      })
      request.on('error', reject)
      request.end()
    })
    const names = response.rawHeaders.filter((value, index) => index % 2 === 0 && value.toLowerCase() === 'x-content-type-options')

    expect(names).toHaveLength(1)
  })
})

// The canonical `review_delta_..._phase5a_r1.md` row is marked
// relocated/rejected in the ledger, but its bytes live only at the
// timestamped `.rejected-*` destination. `/api/run` decorates the canonical
// row with a confined `open_path`; `/api/artifact` then re-confines whatever
// path it is given, so the two routes agree end to end (design §3.3).
describe('canonical relocated artifacts open their confined physical bytes', () => {
  const RELOC_FEATURE = 'BCIN-8194'
  const RELOC_RUN = '20260804T121337Z-20db7926'
  const relocRunDir = () => join(mainRoot, 'output', SKILL, RELOC_FEATURE, 'runs', RELOC_RUN)
  const identityPath = () => join(relocRunDir(), 'context', 'review_delta_BCIN-8194_phase5a_r1.md')
  const relocatedTo = () => `${identityPath()}.rejected-20260804_160841Z`
  const REJECTED_BODY = '# rejected round 1\n\nreviewer notes stay legible after archival.\n'

  beforeEach(() => {
    mkdirSync(join(relocRunDir(), 'context'), { recursive: true })
    writeFileSync(relocatedTo(), REJECTED_BODY, 'utf8')
    writeFileSync(join(relocRunDir(), 'run.json'), JSON.stringify({ run_id: RELOC_RUN, version_at_start: '0.16.12.0' }), 'utf8')
    writeFileSync(join(relocRunDir(), 'trace.jsonl'), [
      { schema_version: 1, kind: 'stage', ts: '2026-08-04T16:08:40.000Z', run_id: null, stage: 'phase5a', attempt: 1, lifecycle: 'open', reason: null, error: null },
      {
        schema_version: 1, kind: 'io', ts: '2026-08-04T16:08:41.000Z', run_id: null, stage: 'phase5a', attempt: 1,
        direction: 'out', path: identityPath(), sha256: null, bytes: null, declared: true, present: false, relocated_to: relocatedTo(),
      },
      { schema_version: 1, kind: 'stage', ts: '2026-08-04T16:08:42.000Z', run_id: null, stage: 'phase5a', attempt: 1, lifecycle: 'close', reason: null, error: null },
    ].map((row) => JSON.stringify(row)).join('\n') + '\n', 'utf8')
  })
  afterEach(() => rmSync(join(mainRoot, 'output', SKILL, RELOC_FEATURE), { recursive: true, force: true }))

  it('decorates the canonical row with distinct identity and confined served-byte provenance', async () => {
    const { detail } = (await get(`/api/run/${SKILL}/${RELOC_FEATURE}/${RELOC_RUN}`)).json()
    const row = detail.artifacts.find((artifact) => artifact.path === identityPath())
    const servedSha256 = createHash('sha256').update(REJECTED_BODY).digest('hex')

    expect(row.artifact_state).toBe('relocated')
    expect(row.identity_path).toBe(identityPath())
    expect(row.open_path).toBe(realpathSync(relocatedTo()))
    expect(row.open_path).not.toBe(row.identity_path)
    expect(row.served_path).toBe(row.open_path)
    expect(row.served_sha256).toBe(servedSha256)
  })

  it('serves the relocated bytes when /api/artifact is asked for the decorated open_path', async () => {
    const { detail } = (await get(`/api/run/${SKILL}/${RELOC_FEATURE}/${RELOC_RUN}`)).json()
    const row = detail.artifacts.find((artifact) => artifact.path === identityPath())

    const openQuery = `/api/artifact?skill=${SKILL}&feature=${RELOC_FEATURE}&run=${RELOC_RUN}&path=${encodeURIComponent(row.open_path)}`
    const response = await fetch(`${base}${openQuery}`)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe(REJECTED_BODY)

    // The stale canonical path no longer exists — asking for IT directly
    // never serves 200, which is exactly why the row needed its own
    // open_path rather than reusing `identity_path` for the link.
    const identityQuery = `/api/artifact?skill=${SKILL}&feature=${RELOC_FEATURE}&run=${RELOC_RUN}&path=${encodeURIComponent(identityPath())}`
    expect((await fetch(`${base}${identityQuery}`)).status).not.toBe(200)
  })

  it('produces null open and served fields once the relocated destination is removed', async () => {
    rmSync(relocatedTo())
    const { detail } = (await get(`/api/run/${SKILL}/${RELOC_FEATURE}/${RELOC_RUN}`)).json()
    const row = detail.artifacts.find((artifact) => artifact.path === identityPath())
    expect(row.open_path).toBeNull()
    expect(row.served_path).toBeNull()
    expect(row.served_sha256).toBeNull()
  })

  // Production mutation this test would have caught: `roundArchival.mjs`
  // appends `.rejected-<timestamp>` AFTER the original extension, so the
  // physical file's own name no longer ends in `.md`. Classifying it by that
  // name alone served it as `application/octet-stream` and silently broke the
  // client's rendered-Markdown negotiation (`readMarkdownResponse` rejects
  // that Content-Type) for every relocated Markdown artifact — caught only by
  // driving a real browser through S1-E4, not by any narrower unit test.
  it('still recognizes the relocated bytes as Markdown despite the archival suffix', async () => {
    const openQuery = `/api/artifact?skill=${SKILL}&feature=${RELOC_FEATURE}&run=${RELOC_RUN}&path=${encodeURIComponent(relocatedTo())}`

    const raw = await fetch(`${base}${openQuery}`)
    expect(raw.status).toBe(200)
    expect(raw.headers.get('content-type')).toBe('text/plain; charset=utf-8')

    const rendered = await fetch(`${base}${openQuery}&view=rendered`)
    expect(rendered.status).toBe(200)
    expect(rendered.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(await rendered.json()).toMatchObject({ kind: 'markdown', raw: REJECTED_BODY })
  })
})

// The server was read-only, and S9-minimal's decision 2 said annotations were
// worth building only once something consumed them. That decision is reversed:
// the page renders them inline and `runTrace.mjs annotations` reads them from
// the CLI, so the store is not write-only.
//
// What replaces "read-only" is not "writable" — it is BOUNDED. There is exactly
// one write route, it is declared in one constant, and everything else that
// could mutate is still refused. The source grep below is the part that matters:
// a second write route added tomorrow would satisfy every runtime assertion
// here by simply not being requested.
describe('the server has exactly one write surface', () => {
  it('refuses every mutating method on every other path with 405', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const response = await fetch(`${base}/api/index`, { method })
      expect(response.status, `${method} /api/index must be refused`).toBe(405)
      expect((await response.json()).error).toBe('NOT_THE_WRITE_SURFACE')
    }
  })

  it('refuses PUT, DELETE and PATCH even on the annotate path — the store is append-only', async () => {
    for (const method of ['PUT', 'DELETE', 'PATCH']) {
      const response = await fetch(`${base}/api/annotate`, { method })
      expect(response.status, `${method} /api/annotate must be refused`).toBe(405)
    }
  })

  it('names the one permitted write in its Allow header rather than claiming GET only', async () => {
    const response = await fetch(`${base}/api/index`, { method: 'DELETE' })
    expect(response.headers.get('allow')).toContain('POST /api/annotate')
  })

  it('declares its whole write surface in ONE constant, so a second route cannot slip in', () => {
    const source = readFileSync(join(TOOL_ROOT, 'server.mjs'), 'utf8')
    const handlers = source.match(/^(?!\s*\/\/).*['"`](POST|PUT|DELETE|PATCH)['"`]/gm) ?? []
    // Every mention must be inside the refusal list or the write-surface
    // declaration. A third place naming a mutating method fails here.
    for (const line of handlers) expect(line).toMatch(/MUTATING_METHODS|WRITE_SURFACE/)
  })

  it('still re-runs nothing, edits no run state and approves no gate', () => {
    // CODE lines only. The comments name generateRunReport precisely to explain
    // why the in-memory buildRunReport is used instead, and a grep that fails on
    // its own explanation teaches the next person to delete the explanation.
    const code = readFileSync(join(TOOL_ROOT, 'server.mjs'), 'utf8')
      .split('\n')
      .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
      .join('\n')
    expect(code).not.toMatch(/generateRunReport|saveState|writeJsonAtomic|runPhase/)
  })
})

describe('dashboard process asset snapshot', () => {
  it('keeps shell, module, and style bytes from startup after every source file changes', async () => {
    // Production mutation caught: calling readFileSync from a request handler
    // for any dashboard asset. That lets a long-lived process combine newly
    // written client bytes with the server implementation it imported earlier.
    const assetRoot = mkdtempSync(join(tmpdir(), 'run-dashboard-assets-'))
    const shellPath = join(assetRoot, 'dashboard.html')
    const modulePath = join(assetRoot, 'app.mjs')
    const stylePath = join(assetRoot, 'base.css')
    const markerA = new Map([
      [shellPath, '<!doctype html><meta name="dashboard-revision" content="__DASHBOARD_REVISION__"><link rel="stylesheet" href="styles/base.css"><script type="module" src="app.mjs"></script><!-- marker A -->'],
      [modulePath, "export const marker = 'marker A'\n"],
      [stylePath, '.marker::before{content:"marker A"}\n'],
    ])
    const markerB = new Map([
      [shellPath, '<!doctype html><meta name="dashboard-revision" content="__DASHBOARD_REVISION__"><link rel="stylesheet" href="styles/base.css"><script type="module" src="app.mjs"></script><!-- marker B -->'],
      [modulePath, "export const marker = 'marker B'\n"],
      [stylePath, '.marker::before{content:"marker B"}\n'],
    ])
    for (const [path, bytes] of markerA) writeFileSync(path, bytes, 'utf8')

    const dashboardAssetManifest = [
      { route: '/', path: shellPath, contentType: 'text/html; charset=utf-8' },
      { route: '/app.mjs', path: modulePath, contentType: 'text/javascript; charset=utf-8' },
      { route: '/styles/base.css', path: stylePath, contentType: 'text/css; charset=utf-8' },
    ]
    const isolated = startServer({ mainRoot, port: 0, floor: null, dashboardAssetManifest })
    try {
      await new Promise((resolve) => isolated.once('listening', resolve))
      for (const [path, bytes] of markerB) writeFileSync(path, bytes, 'utf8')
      const isolatedBase = `http://127.0.0.1:${isolated.address().port}`
      const shell = await fetch(`${isolatedBase}/`)
      const revision = shell.headers.get(DASHBOARD_REVISION_HEADER)
      const routes = dashboardAssetManifest.map(({ route }) => route === '/' ? '/' : `/assets/${revision}${route}`)
      const responses = await Promise.all(routes.map(async (route) => {
        const response = route === '/' ? shell : await fetch(`${isolatedBase}${route}`)
        return { route, status: response.status, body: await response.text() }
      }))

      expect(responses.map(({ route, status, body }) => ({
        route,
        status,
        hasMarkerA: body.includes('marker A'),
        hasMarkerB: body.includes('marker B'),
      }))).toEqual(routes.map((route) => ({
        route, status: 200, hasMarkerA: true, hasMarkerB: false,
      })))
    } finally {
      await new Promise((resolve) => isolated.close(resolve))
      rmSync(assetRoot, { recursive: true, force: true })
    }
  })
})

describe('dashboard upgrade compatibility guard', () => {
  it('keeps a restart-and-reload remedy visible when a previous handler hot-reads the new shell', async () => {
    const previousServer = createHttpServer((request, response) => {
      if (request.url === '/' || request.url === '/index.html') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        return response.end(readFileSync(join(TOOL_ROOT, 'static', 'dashboard.html')))
      }
      response.writeHead(404, { 'content-type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify({ error: 'NO_SUCH_ROUTE', detail: request.url }))
    })

    try {
      await new Promise((resolve) => previousServer.listen(0, '127.0.0.1', resolve))
      const previousBase = `http://127.0.0.1:${previousServer.address().port}`
      const shell = await (await fetch(`${previousBase}/`)).text()
      const module = await fetch(`${previousBase}/app.mjs`)
      const guard = new JSDOM(shell).window.document.querySelector('#asset-load-guard')

      expect(module.status).toBe(404)
      expect(guard?.hidden).toBe(false)
      expect(guard?.textContent).toMatch(/restart.*run-dashboard.*reload/i)
    } finally {
      await new Promise((resolve) => previousServer.close(resolve))
    }
  })

  it('keeps the shell remedy visible when the server restarts before its module request', async () => {
    const assetRoot = mkdtempSync(join(tmpdir(), 'run-dashboard-restart-'))
    const modulePath = join(assetRoot, 'app.mjs')
    writeFileSync(modulePath, "export const marker = 'before restart'\n", 'utf8')
    const dashboardAssetManifest = [
      { route: '/', path: join(TOOL_ROOT, 'static', 'dashboard.html'), contentType: 'text/html; charset=utf-8' },
      { route: '/app.mjs', path: modulePath, contentType: 'text/javascript; charset=utf-8' },
    ]
    const beforeRestart = startServer({ mainRoot, port: 0, floor: null, dashboardAssetManifest })
    let afterRestart

    try {
      await new Promise((resolve) => beforeRestart.once('listening', resolve))
      const port = beforeRestart.address().port
      const shell = await fetch(`http://127.0.0.1:${port}/`)
      const revision = shell.headers.get(DASHBOARD_REVISION_HEADER)
      const document = new JSDOM(await shell.text()).window.document
      await new Promise((resolve) => beforeRestart.close(resolve))

      writeFileSync(modulePath, "export const marker = 'after restart'\n", 'utf8')
      afterRestart = startServer({ mainRoot, port, floor: null, dashboardAssetManifest })
      await new Promise((resolve) => afterRestart.once('listening', resolve))
      const module = await fetch(`http://127.0.0.1:${port}/assets/${revision}/app.mjs`)

      expect(module.status).toBe(409)
      expect(await module.json()).toMatchObject({
        error: 'dashboard_revision_mismatch',
        remedy: 'reload_dashboard',
      })
      const guard = document.querySelector('#asset-load-guard')
      expect(guard?.hidden).toBe(false)
      expect(guard?.textContent).toMatch(/restart.*run-dashboard.*reload/i)
    } finally {
      if (afterRestart) await new Promise((resolve) => afterRestart.close(resolve))
      else if (beforeRestart.listening) await new Promise((resolve) => beforeRestart.close(resolve))
      rmSync(assetRoot, { recursive: true, force: true })
    }
  })
})

describe('dashboard asset allow-list and revision protocol', () => {
  it('keeps the top-level request dispatcher below the 50-line boundary', () => {
    // Production mutation caught: route-specific matching and decoding growing
    // back into handleRequest until one security gate becomes hard to audit.
    const program = parse(readFileSync(join(TOOL_ROOT, 'server.mjs'), 'utf8'), {
      ecmaVersion: 'latest', sourceType: 'module', locations: true,
    })
    const declaration = program.body
      .find((node) => node.type === 'ExportNamedDeclaration' && node.declaration?.id?.name === 'handleRequest')
      ?.declaration

    expect(declaration).toBeDefined()
    expect(declaration.loc.end.line - declaration.loc.start.line + 1).toBeLessThan(50)
  })

  it('serves every allow-listed module and style with fixed type and security headers', async () => {
    const shell = await fetch(`${base}/`)
    const revision = shell.headers.get(DASHBOARD_REVISION_HEADER)
    for (const asset of DASHBOARD_ASSET_MANIFEST.filter(({ route }) => route !== '/')) {
      const response = await fetch(`${base}/assets/${revision}${asset.route}`)
      expect(response.status, asset.route).toBe(200)
      expect(response.headers.get('content-type'), asset.route).toBe(asset.contentType)
      expect(response.headers.get('cache-control'), asset.route).toBe('no-store')
      expect(response.headers.get('x-content-type-options'), asset.route).toBe('nosniff')
      expect(response.headers.get(DASHBOARD_REVISION_HEADER), asset.route).toBe(revision)
    }
  })

  it('refuses unknown and traversal-shaped asset paths without touching the filesystem', async () => {
    const shell = await fetch(`${base}/`)
    const revision = shell.headers.get(DASHBOARD_REVISION_HEADER)
    expect((await fetch(`${base}/assets/${revision}/absent.mjs`)).status).toBe(404)

    const traversal = await new Promise((resolve, reject) => {
      const request = httpRequest({
        host: '127.0.0.1', port: server.address().port,
        path: `/assets/${revision}/%2e%2e%2fserver.mjs`,
      }, (response) => {
        response.resume()
        response.on('end', () => resolve(response))
      })
      request.on('error', reject)
      request.end()
    })
    expect(traversal.statusCode).toBe(404)
  })

  it('refuses traversal in an absolute-form request target before URL normalization', async () => {
    // Production mutation caught: checking only req.url values beginning with
    // `/assets/` lets proxy-style absolute targets normalize `core/../app.mjs`
    // to the allow-listed app route and return its bytes.
    const shell = await fetch(`${base}/`)
    const revision = shell.headers.get(DASHBOARD_REVISION_HEADER)
    const port = server.address().port
    const response = await new Promise((resolve, reject) => {
      const request = httpRequest({
        host: '127.0.0.1', port,
        path: `http://127.0.0.1:${port}/assets/${revision}/core/../app.mjs`,
      }, (incoming) => {
        incoming.resume()
        incoming.on('end', () => resolve(incoming))
      })
      request.on('error', reject)
      request.end()
    })

    expect(response.statusCode).toBe(404)
  })

  it('continues to serve a valid absolute-form asset request target', async () => {
    const shell = await fetch(`${base}/`)
    const revision = shell.headers.get(DASHBOARD_REVISION_HEADER)
    const port = server.address().port
    const response = await new Promise((resolve, reject) => {
      const request = httpRequest({
        host: '127.0.0.1', port,
        path: `http://127.0.0.1:${port}/assets/${revision}/app.mjs`,
      }, (incoming) => {
        incoming.resume()
        incoming.on('end', () => resolve(incoming))
      })
      request.on('error', reject)
      request.end()
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers[DASHBOARD_REVISION_HEADER]).toBe(revision)
  })

  it('refuses a scheme-relative request target before URL normalization', async () => {
    // Production mutation caught: treating `//authority/...` as an origin-form
    // path skips raw asset validation, while new URL interprets the authority
    // and normalizes `core/../app.mjs` to an allow-listed route.
    const shell = await fetch(`${base}/`)
    const revision = shell.headers.get(DASHBOARD_REVISION_HEADER)
    const port = server.address().port
    const response = await new Promise((resolve, reject) => {
      const request = httpRequest({
        host: '127.0.0.1', port,
        path: `//localhost:${port}/assets/${revision}/core/../app.mjs`,
      }, (incoming) => {
        incoming.resume()
        incoming.on('end', () => resolve(incoming))
      })
      request.on('error', reject)
      request.end()
    })

    expect(response.statusCode).toBe(404)
  })

  it('returns an explicit reload remedy for stale asset and API revisions', async () => {
    const staleRevision = '0'.repeat(64)
    const asset = await fetch(`${base}/assets/${staleRevision}/app.mjs`)
    expect(asset.status).toBe(409)
    expect((await asset.json())).toMatchObject({ error: 'dashboard_revision_mismatch' })

    const api = await fetch(`${base}/api/index`, {
      headers: { [DASHBOARD_REVISION_HEADER]: staleRevision },
    })
    expect(api.status).toBe(409)
    const body = await api.json()
    expect(body.error).toBe('dashboard_revision_mismatch')
    expect(body.detail).toMatch(/reload/i)
  })
})

describe('POST /api/annotate', () => {
  const annotate = (payload) => fetch(`${base}/api/annotate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })

  const target = (over = {}) => ({ skill: SKILL, feature: FEATURE, run_id: RUN_ID, kind: 'phase', ref: 'phase5a', ...over })

  it('accepts an annotation and returns the stored record', async () => {
    const response = await annotate({ target: target(), severity: 'error', body: 'the 3 gate failures here are round 1, not the verdict' })
    expect(response.status).toBe(201)
    const { annotation } = await response.json()
    expect(annotation).toMatchObject({ severity: 'error', target: { kind: 'phase', ref: 'phase5a' } })
    expect(annotation.annotation_id).toBeTruthy()
  })

  it('reads it back on the run route, filed under the row it was written against', async () => {
    await annotate({ target: target({ kind: 'artifact', ref: '/x/evidence.md', label: 'evidence.md' }), severity: 'blocker', body: 'this is the evidence' })
    const { annotations } = await get(`/api/run/${SKILL}/${FEATURE}/${RUN_ID}`).then((r) => r.json())
    expect(annotations.by_target['artifact:/x/evidence.md']).toHaveLength(1)
    expect(annotations.by_target['artifact:/x/evidence.md'][0]).toMatchObject({
      storage_path: join(mainRoot, 'output', '.annotations', SKILL, FEATURE, `${RUN_ID}.jsonl`),
      storage_line: expect.any(Number),
    })
    expect(annotations.totals.blocker).toBeGreaterThanOrEqual(1)
  })

  it('survives a restart, because the store is a file and not memory', async () => {
    await annotate({ target: target({ kind: 'run', ref: null }), severity: 'note', body: 'this run is the pilot' })
    const before = await get(`/api/run/${SKILL}/${FEATURE}/${RUN_ID}`).then((r) => r.json())

    server.close()
    server = startServer({ mainRoot, port: 0 })
    await new Promise((resolve) => server.once('listening', resolve))
    base = `http://127.0.0.1:${server.address().port}`

    const after = await get(`/api/run/${SKILL}/${FEATURE}/${RUN_ID}`).then((r) => r.json())
    expect(after.annotations.totals.total).toBe(before.annotations.totals.total)
  })

  // The whole reason the store lives outside the run tree: the completeness
  // gate, the report's staleness check and the artifact walk all measure that
  // directory, and a viewer that wrote into it would change their answers by
  // being used.
  it('writes nothing into the run directory', async () => {
    const before = readdirSync(runDir)
    await annotate({ target: target(), severity: 'note', body: 'a note' })
    expect(readdirSync(runDir)).toEqual(before)
  })

  it('files the record under output/.annotations, outside every run', async () => {
    await annotate({ target: target(), severity: 'note', body: 'a note' })
    const stored = join(mainRoot, 'output', '.annotations', SKILL, FEATURE, `${RUN_ID}.jsonl`)
    expect(readFileSync(stored, 'utf8')).toMatch(/a note/)
  })

  // 403 and not 404: a 404 would read as "no such run" and hide the attempt
  // behind what looks like a typo.
  it('refuses a traversal in the coordinates with 403, before it looks at the disk', async () => {
    for (const bad of ['../../etc', '..', 'a/b']) {
      const response = await annotate({ target: target({ skill: bad }), severity: 'note', body: 'x' })
      expect(response.status, bad).toBe(403)
      expect((await response.json()).error).toBe('INVALID_LAYOUT_SEGMENT')
    }
  })

  it('404s for a run that is not on disk — annotations attach to real runs', async () => {
    const response = await annotate({ target: target({ run_id: '20260101T000000Z-nosuchrun' }), severity: 'note', body: 'x' })
    expect(response.status).toBe(404)
  })

  it('400s an annotation with an empty body rather than storing a row that says a row exists', async () => {
    const response = await annotate({ target: target(), severity: 'note', body: '   ' })
    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe('INVALID_ANNOTATION')
  })

  it('400s a body that is not JSON', async () => {
    const response = await fetch(`${base}/api/annotate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'not json' })
    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe('BODY_NOT_JSON')
  })

  it('413s a body over the cap instead of buffering whatever is sent', async () => {
    const response = await annotate({ target: target(), severity: 'note', body: 'x'.repeat(100 * 1024) })
    expect(response.status).toBe(413)
  })

  // Append-only: a correction is a new record with the same id, and the fold
  // resolves them. Both are in the file.
  it('supersedes an earlier annotation when the same id is sent again', async () => {
    const { annotation } = await annotate({ target: target(), severity: 'note', body: 'first thought' }).then((r) => r.json())
    await annotate({ annotation_id: annotation.annotation_id, target: target(), severity: 'error', body: 'actually a resume race' })

    const { annotations } = await get(`/api/run/${SKILL}/${FEATURE}/${RUN_ID}`).then((r) => r.json())
    const current = annotations.by_target['phase:phase5a'].find((row) => row.annotation_id === annotation.annotation_id)
    expect(current).toMatchObject({ body: 'actually a resume race', severity: 'error', revisions: 2 })

    const stored = readFileSync(join(mainRoot, 'output', '.annotations', SKILL, FEATURE, `${RUN_ID}.jsonl`), 'utf8')
    expect(stored).toMatch(/first thought/)
  })

  it('retracts by superseding, leaving the original in the log', async () => {
    const { annotation } = await annotate({ target: target(), severity: 'note', body: 'never mind this' }).then((r) => r.json())
    await annotate({ annotation_id: annotation.annotation_id, target: target(), retracted: true, body: '' })

    const { annotations } = await get(`/api/run/${SKILL}/${FEATURE}/${RUN_ID}`).then((r) => r.json())
    const surviving = (annotations.by_target['phase:phase5a'] ?? []).map((row) => row.annotation_id)
    expect(surviving).not.toContain(annotation.annotation_id)
    expect(readFileSync(join(mainRoot, 'output', '.annotations', SKILL, FEATURE, `${RUN_ID}.jsonl`), 'utf8')).toMatch(/never mind this/)
  })

  // A client-supplied author on a localhost tool with no auth says whatever the
  // client typed, which is worse than "unknown" — it looks like attribution.
  it('takes the author from git config, never from the request', async () => {
    const { annotation } = await annotate({ target: target(), severity: 'note', body: 'x', author: 'someone-else@example.com' }).then((r) => r.json())
    expect(annotation.author).not.toBe('someone-else@example.com')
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
    // even though this run traced nothing at all. Follow production TRACE_PIPELINE
    // (comprehensive PHASE_ORDER), never a stale reserved-set length.
    expect(body.detail.phases).toHaveLength(TRACE_PIPELINE.length)
    expect(TRACE_PIPELINE).toHaveLength(15)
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

  it('recomputes when task state is newer than the report, so explanatory state cannot stay stale', async () => {
    writeFileSync(join(runDir2(), 'run_report.json'), JSON.stringify({ run: {}, stages: [] }), 'utf8')
    writeFileSync(join(runDir2(), 'task.json'), JSON.stringify({ current_phase: 'phase_7_finalization' }), 'utf8')
    const future = Date.now() / 1000 + 60
    utimesSync(join(runDir2(), 'task.json'), future, future)

    expect((await detailFor(RUN2)).source).toBe('recomputed_stale')
  })

  it('recomputes an unparsable report under its own label, not as an absent one', async () => {
    writeFileSync(join(runDir2(), 'run_report.json'), '{ this is not json', 'utf8')
    expect((await detailFor(RUN2)).source).toBe('recomputed_unparsable_report')
  })

  it('serves a committed report as on_disk when the trace is older', async () => {
    expect((await detailFor(RUN_ID)).source).toBe('on_disk')
  })

  // §2 of leftovers-after-dashboard-enhancements.md. An mtime comparison answers
  // "was this file touched after the trace", which a hand-written or copied
  // report passes trivially — and 4 of the 5 committed reports on disk carry
  // `generated_at: null`, because they were written before 0.15.75.0 taught the
  // writer to stamp by default and were deliberately not retro-filled.
  describe('does the committed report come from this trace', () => {
    // The RECOMPUTED view of the same directory, taken from the tool rather than
    // guessed. The status matters as much as the verdict: the comparison is
    // DECLINED when the two run statuses differ, so a hardcoded status would
    // silently exercise the declined path instead of a disagreement.
    const recomputedFor = async (runId) => (await detailFor(runId)).detail

    const commit = (report) => writeFileSync(join(runDir2(), 'run_report.json'), JSON.stringify(report), 'utf8')

    const committedLike = (recomputed, completeness) => ({
      report_schema_version: REPORT_SCHEMA_VERSION,
      generated_at: '2026-07-30T00:00:00.000Z',
      run: { run_id: RUN2, status: recomputed.run.status },
      stages: [],
      units: [],
      artifacts: [],
      llm_calls: [],
      errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
      metrics: {},
      completeness,
      trace_health: { lines_total: 0, unparsable_lines: 0, write_failures: [] },
    })

    it('reports a null generated_at as unknown provenance, not as a committed report', async () => {
      const recomputed = await recomputedFor(RUN2)
      commit({ ...committedLike(recomputed, recomputed.completeness), generated_at: null })

      const body = await detailFor(RUN2)
      expect(body.source).toBe('unknown_provenance')
      expect(body.provenance.stamped).toBe(false)
    })

    it('says so when the committed numbers disagree with the trace beside them', async () => {
      // A stage the cost tracker recorded and the trace never did — the
      // `untraced_stage` violation, written BEFORE the report so the report is
      // still the newer file and the mtime check still calls it fresh. That is
      // the point: freshness is not provenance.
      writeFileSync(join(runDir2(), 'cost_events.jsonl'),
        `${JSON.stringify({ kind: 'start', stage: 'phase4c', attempt: 1, ts: '2026-07-28T05:00:00.000Z' })}\n`, 'utf8')

      const recomputed = await recomputedFor(RUN2)
      expect(recomputed.completeness.verdict).not.toBe('pass')
      commit(committedLike(recomputed, { verdict: 'pass', evaluated: true, reason: null, violations: [] }))

      const body = await detailFor(RUN2)
      expect(body.source).toBe('on_disk_disagrees_with_trace')
      expect(body.provenance.comparable).toBe(true)
      expect(body.provenance.agrees).toBe(false)
      // Both numbers, labelled which is which — that is the whole question the
      // screen has to answer, and `differences` is where it is answered.
      expect(body.provenance.differences).toContainEqual({
        field: 'completeness.verdict',
        committed: 'pass',
        recomputed: recomputed.completeness.verdict,
      })
      // The committed report is still what is SERVED. It is real, it is just not
      // the reduction of this directory.
      expect(body.detail.completeness.verdict).toBe('pass')
    })

    it('agrees quietly when the committed report really is the reduction', async () => {
      const recomputed = await recomputedFor(RUN2)
      commit(committedLike(recomputed, recomputed.completeness))

      const body = await detailFor(RUN2)
      expect(body.source).toBe('on_disk')
      expect(body.provenance.agrees).toBe(true)
      expect(body.provenance.differences).toEqual([])
    })

    it('projects live relocation lineage over a fresh legacy committed artifact ledger', async () => {
      const sourcePath = join(runDir2(), 'context', 'review_delta_BCIN-9999_phase5a_r1.md')
      const relocatedTo = `${sourcePath}.rejected-20260804_160841Z`
      mkdirSync(join(runDir2(), 'context'), { recursive: true })
      writeFileSync(relocatedTo, '# rejected delta', 'utf8')
      const io = (path, present, relocation = null, declared = true) => ({
        schema_version: 1,
        kind: 'io',
        ts: '2026-08-04T16:08:41.000Z',
        run_id: null,
        stage: 'phase5a',
        attempt: 1,
        direction: 'out',
        path,
        sha256: null,
        bytes: null,
        declared,
        present,
        relocated_to: relocation,
      })
      const stage = (lifecycle) => ({
        schema_version: 1,
        kind: 'stage',
        ts: '2026-08-04T16:08:41.000Z',
        run_id: null,
        stage: 'phase5a',
        attempt: 1,
        lifecycle,
        reason: null,
        error: null,
      })
      writeFileSync(join(runDir2(), 'trace.jsonl'), [
        stage('open'),
        io(sourcePath, false),
        io(sourcePath, false, relocatedTo),
        io(sourcePath, false),
        io(relocatedTo, true, null, false),
        stage('close'),
      ].map(JSON.stringify).join('\n') + '\n', 'utf8')
      writeFileSync(join(runDir2(), 'cost_events.jsonl'), [
        { kind: 'start', stage: 'phase5a', attempt: 1, timestamp: '2026-08-04T16:08:41.000Z', lifecycle: 'open' },
        { kind: 'end', stage: 'phase5a', attempt: 1, timestamp: '2026-08-04T16:08:42.000Z', lifecycle: 'close' },
      ].map(JSON.stringify).join('\n') + '\n', 'utf8')
      const recomputed = await recomputedFor(RUN2)
      const legacySource = {
        ...recomputed.artifacts.find((row) => row.path === sourcePath),
        relocated_to: null,
        missing: true,
        // Genuine legacy committed rows predate attempt-scoped output state.
        // JSON serialization drops this key, forcing the live overlay to
        // restore it from the immutable trace.
        state_key: undefined,
      }
      commit({
        ...committedLike(recomputed, recomputed.completeness),
        artifacts: recomputed.artifacts.map((row) => ({
          ...(row.path === sourcePath ? legacySource : row),
          declared: row.origin === 'declared',
        })),
        stages: recomputed.phases.map((stage) => stage.stage === 'phase5a' ? {
          ...stage,
          attempts: stage.attempts.map((attempt) => ({
            ...attempt,
            artifacts: { ...attempt.artifact_counts, declared_out: 3, missing_out: 3 },
            llm_calls: attempt.llm_counts,
          })),
        } : {
          ...stage,
          attempts: stage.attempts.map((attempt) => ({
            ...attempt,
            artifacts: attempt.artifact_counts,
            llm_calls: attempt.llm_counts,
          })),
        }),
        metrics: {
          ...Object.fromEntries(recomputed.metrics.map((row) => [row.id, {
            measurable: row.measurable,
            value: row.value,
            reason: row.reason,
          }])),
          artifacts_missing: { measurable: true, value: 1, reason: null },
        },
      })

      const body = await detailFor(RUN2)
      expect(body.source).toBe('on_disk')
      expect(body.detail.artifacts.find((row) => row.path === sourcePath)).toMatchObject({
        artifact_state: 'relocated', relocated_to: relocatedTo, missing: false,
      })
      // The canonical row keeps its identity fields AND gets a server-confined
      // open_path pointing at the physical, timestamped destination — the
      // whole point of decorateArtifactOpenPaths (design §3.3).
      const relocatedRow = body.detail.artifacts.find((row) => row.path === sourcePath)
      expect(relocatedRow.identity_path).toBe(sourcePath)
      expect(relocatedRow.open_path).toBe(realpathSync(relocatedTo))
      expect(body.detail.phases.find((row) => row.stage === 'phase5a').attempts[0].artifact_counts)
        .toMatchObject({ declared_out: 1, missing_out: 0 })
      expect(body.detail.metrics.find((row) => row.id === 'artifacts_missing'))
        .toMatchObject({ measurable: true, value: 0 })

      rmSync(relocatedTo)
      const deleted = await detailFor(RUN2)
      expect(deleted.detail.artifacts.find((row) => row.path === sourcePath)).toMatchObject({
        artifact_state: 'missing_required', relocation_present: false, missing: true,
      })
      // Once the physical destination is gone, the row is non-openable —
      // never a link to bytes that used to be there.
      expect(deleted.detail.artifacts.find((row) => row.path === sourcePath).open_path).toBeNull()
      expect(deleted.detail.metrics.find((row) => row.id === 'artifacts_missing'))
        .toMatchObject({ measurable: true, value: 1 })
      expect(deleted.detail.completeness).toMatchObject({ verdict: 'fail', evaluated: true })
      const deletedPhase = deleted.detail.phases.find((row) => row.stage === 'phase5a')
      expect(deletedPhase.attempts[0].artifact_counts)
        .toMatchObject({ missing_out: 1 })
      expect(deletedPhase.outstanding_count).toBe(1)
    })

    it('does not let a committed dangling relocation pointer suppress a real missing output', async () => {
      const sourcePath = join(runDir2(), 'context', 'review_delta_BCIN-9999_phase5a_r1.md')
      mkdirSync(join(runDir2(), 'context'), { recursive: true })
      writeFileSync(join(runDir2(), 'trace.jsonl'), JSON.stringify({
        schema_version: 1,
        kind: 'io',
        ts: '2026-08-04T16:08:41.000Z',
        run_id: null,
        stage: 'phase5a',
        attempt: 1,
        direction: 'out',
        path: sourcePath,
        sha256: null,
        bytes: null,
        declared: true,
        present: false,
        relocated_to: `${sourcePath}.rejected-missing`,
      }) + '\n', 'utf8')
      const recomputed = await recomputedFor(RUN2)
      commit({
        ...committedLike(recomputed, { verdict: 'pass', evaluated: true, reason: null, violations: [] }),
        artifacts: recomputed.artifacts.map((row) => row.path === sourcePath ? {
          ...row,
          declared: true,
          relocation_present: true,
          missing: false,
        } : { ...row, declared: row.origin === 'declared' }),
        metrics: { artifacts_missing: { measurable: true, value: 0, reason: null } },
      })

      const body = await detailFor(RUN2)
      expect(body.detail.artifacts.find((row) => row.path === sourcePath)).toMatchObject({
        artifact_state: 'missing_required',
        relocation_present: false,
        missing: true,
      })
      expect(body.detail.artifacts.find((row) => row.path === sourcePath).open_path).toBeNull()
      expect(body.detail.metrics.find((row) => row.id === 'artifacts_missing'))
        .toMatchObject({ measurable: true, value: 1 })
      expect(body.detail.completeness).toMatchObject({ verdict: 'fail', evaluated: true })
    })

    it('carries provenance on the stamped fixture, and none on a recompute', async () => {
      expect((await detailFor(RUN_ID)).provenance.stamped).toBe(true)
      expect((await detailFor(RUN2)).provenance).toBeNull()
    })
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
    // An unregistered skill has no oracle for "which phases should exist", so a
    // recomputed report shows only what ran — and looks complete.
    const other = join(mainRoot, 'output', 'some-unregistered-skill', FEATURE, 'runs', RUN2)
    mkdirSync(other, { recursive: true })
    writeFileSync(join(other, 'run.json'), '{}', 'utf8')

    const body = (await get(`/api/run/some-unregistered-skill/${FEATURE}/${RUN2}`)).json()
    expect(body.source).toBe('recomputed_absent')
    expect(body.notice).toMatch(/no pipeline is registered/)
    expect(body.detail.phases).toEqual([])
    rmSync(join(mainRoot, 'output', 'some-unregistered-skill'), { recursive: true, force: true })
  })

  it('recomputes a v6 run with absent profile stages visibly not_reserved', async () => {
    const v6Skill = 'qa-plan-orchestrator-static-streamlined-v6'
    const v6Dir = join(mainRoot, 'output', v6Skill, FEATURE, 'runs', RUN2)
    mkdirSync(v6Dir, { recursive: true })
    writeFileSync(join(v6Dir, 'run.json'), JSON.stringify({
      experiment: { profile_id: 'static-s4', arm_id: 'static-s4' },
    }), 'utf8')

    const body = (await get(`/api/run/${v6Skill}/${FEATURE}/${RUN2}`)).json()
    expect(body.detail.phases).toHaveLength(12)
    expect(body.detail.phases.filter((row) => row.disposition === 'not_reserved').map((row) => row.stage)).toEqual([
      'coverage_ledger', 'canonical_draft', 'coverage_xf_audit', 'checkpoint_quality_audit',
    ])
    expect(body.detail.phases.some((row) => row.outcome === 'skipped')).toBe(false)
    rmSync(join(mainRoot, 'output', v6Skill), { recursive: true, force: true })
  })

  // The BCIN-8194 failure, at the level it was invisible at. A qa-browser-test
  // run whose whole 531-line trace was healthy rendered a ZERO-row ledger and a
  // completeness gate reading `pass, 0 violations` — a gate passing over an
  // empty expectation set, which is indistinguishable on the page from a clean
  // run. Reserving the rows is half the fix; reading the right cost channel is
  // the other half, and this asserts both off ONE fixture so neither can regress
  // alone.
  describe('a qa-browser-test run', () => {
    const qbtDir = () => join(mainRoot, 'output', 'qa-browser-test', FEATURE, 'runs', RUN2)

    beforeEach(() => {
      mkdirSync(qbtDir(), { recursive: true })
      writeFileSync(join(qbtDir(), 'run.json'), JSON.stringify({
        run_id: RUN2, started_at: '2026-07-28T10:04:33.952Z', finalized_at: '2026-07-29T02:36:14.778Z',
      }), 'utf8')
      // qa-browser-test's cost channel is events.jsonl. cost_events.jsonl is
      // deliberately ABSENT — reading the orchestrator's name here is exactly
      // what reported `init` as a stage that never started.
      writeFileSync(join(qbtDir(), 'events.jsonl'), [
        '{"kind":"start","stage":"init","attempt":1,"timestamp":"2026-07-28T10:04:33.953Z"}',
        '{"kind":"end","stage":"init","attempt":1,"timestamp":"2026-07-28T10:04:34.010Z"}',
      ].join('\n') + '\n', 'utf8')
      writeFileSync(join(qbtDir(), 'trace.jsonl'), [
        '{"schema_version":1,"kind":"stage","ts":"2026-07-28T10:04:33.952Z","run_id":"' + RUN2 + '","stage":"init","attempt":1,"lifecycle":"open"}',
        '{"schema_version":1,"kind":"stage","ts":"2026-07-28T10:04:34.012Z","run_id":"' + RUN2 + '","stage":"init","attempt":1,"lifecycle":"close"}',
      ].join('\n') + '\n', 'utf8')
    })
    afterEach(() => rmSync(join(mainRoot, 'output', 'qa-browser-test'), { recursive: true, force: true }))

    const recompute = async () => (await get(`/api/run/qa-browser-test/${FEATURE}/${RUN2}`)).json()

    it('reserves all 14 phases instead of rendering an empty ledger', async () => {
      const body = await recompute()
      expect(body.source).toBe('recomputed_absent')
      expect(body.notice).toBeNull()
      expect(body.detail.phases).toHaveLength(14)
      expect(body.detail.headline.phases_total).toBe(14)
    })

    it('reads its attempts from events.jsonl, so a stage that ran is not reported not_run', async () => {
      const { detail } = await recompute()
      const init = detail.phases.find((row) => row.stage === 'init')
      expect(init.disposition).toBe('closed_clean')
      // And the ones that genuinely did not run still say so.
      expect(detail.phases.filter((row) => row.disposition === 'not_run')).toHaveLength(13)
    })

    it('serves the manifest version as the authoritative execution contract', async () => {
      writeFileSync(join(qbtDir(), 'coverage_execution_manifest.json'), JSON.stringify({
        coverage_contract_version: 3,
      }), 'utf8')

      const { detail } = await recompute()
      expect(detail.execution_contract).toMatchObject({
        version: 3,
        label: 'v3',
        status: 'valid',
        source: join(qbtDir(), 'coverage_execution_manifest.json'),
      })
    })

    it('projects producer-persisted S4/S5 modes and trace applicability into the run detail', async () => {
      const feedback = join(qbtDir(), 'v3_user_feedback.md')
      const manifest = {
        coverage_contract_version: 3,
        expected_counts: { campaigns: 2, checks: 5, units: 3 },
      }
      writeFileSync(join(qbtDir(), 'coverage_execution_manifest.json'), JSON.stringify({
        coverage_contract_version: 3,
      }), 'utf8')
      writeFileSync(join(qbtDir(), 'task.json'), JSON.stringify({
        stages: {
          profile_collection: null,
          test_plan: { status: 'completed', ...deterministicProjectionMode(manifest) },
          review: { status: 'completed', ...deterministicIntegrityReviewMode() },
        },
      }), 'utf8')
      writeFileSync(join(qbtDir(), 'events.jsonl'), [
        '{"kind":"start","stage":"test_plan","attempt":1,"timestamp":"2026-07-28T10:04:33.953Z"}',
        '{"kind":"end","stage":"test_plan","attempt":1,"timestamp":"2026-07-28T10:04:34.010Z"}',
        '{"kind":"start","stage":"review","attempt":1,"timestamp":"2026-07-28T10:04:34.011Z"}',
        '{"kind":"end","stage":"review","attempt":1,"timestamp":"2026-07-28T10:04:34.020Z"}',
      ].join('\n') + '\n', 'utf8')
      writeFileSync(join(qbtDir(), 'trace.jsonl'), [
        JSON.stringify({ kind: 'stage', stage: 'test_plan', attempt: 1, lifecycle: 'open', ts: '2026-07-28T10:04:33.953Z' }),
        JSON.stringify({ kind: 'stage', stage: 'test_plan', attempt: 1, lifecycle: 'close', ts: '2026-07-28T10:04:34.010Z' }),
        JSON.stringify({ kind: 'stage', stage: 'review', attempt: 1, lifecycle: 'open', ts: '2026-07-28T10:04:34.011Z' }),
        JSON.stringify({ kind: 'stage', stage: 'review', attempt: 1, lifecycle: 'close', ts: '2026-07-28T10:04:34.020Z' }),
        JSON.stringify({
          kind: 'io', stage: 'test_plan', attempt: 1, direction: 'out', path: feedback,
          declared: false, present: false, artifact_state: 'skipped',
          applicability_reason: '--skip-confirm accepted the snapshot',
          activation_condition: 'operator rejects snapshot', impact: 'none',
        }),
      ].join('\n') + '\n', 'utf8')

      const { detail } = await recompute()
      expect(detail.phases.find((row) => row.stage === 'test_plan')).toMatchObject({
        execution_mode: 'deterministic_projection', expected_llm_calls: 0,
        execution_steps: [
          { name: 'execution_contract_ingest' },
          { name: 'schema_digest_validation' },
          { name: 'manifest_freeze' },
          { name: 'scenario_projection', counts: { campaigns: 2, checks: 5, scenarios: 3 } },
        ],
      })
      expect(detail.phases.find((row) => row.stage === 'review')).toMatchObject({
        execution_mode: 'deterministic_integrity_review', expected_llm_calls: 0,
        execution_steps: [{ name: 'rollout_mode_gate' }, { name: 'frozen_manifest_integrity_gate' }],
      })
      expect(detail.artifacts.find((row) => row.path === feedback)).toMatchObject({
        artifact_state: 'skipped', missing: false,
        applicability_reason: '--skip-confirm accepted the snapshot',
      })
    })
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
  it('carries the orchestrator pipeline and its 15-phase legend', () => {
    const profile = skillProfile('qa-plan-orchestrator')
    expect(profile.pipeline).toEqual(TRACE_PIPELINE)
    expect(profile.pipeline).toHaveLength(15)
    expect(profile.phaseNotes.phase_4c_compress.label).toBe('P4c')
  })

  // qa-browser-test owns a SECOND pipeline and names its cost channel
  // differently. Both facts have to be registered together: a pipeline with the
  // wrong channel reserves all 14 rows and then reports every one of them
  // `not_run`, which is a worse answer than the empty ledger it replaces.
  it('carries the qa-browser-test pipeline, post-completion stages included', () => {
    const profile = skillProfile('qa-browser-test')
    expect(profile.pipeline).toHaveLength(14)
    expect(profile.pipeline.filter((row) => row.post_completion).map((row) => row.stage))
      .toEqual(['repro_report', 'suggestion_generation', 'github_issues'])
  })

  it('names each skill its own cost channel, because the gate must not guess', () => {
    expect(skillProfile('qa-browser-test').costEvents).toBe('events.jsonl')
    expect(skillProfile('qa-plan-orchestrator').costEvents).toBe('cost_events.jsonl')
  })

  it('answers empty defaults for an unregistered skill, so it still renders', () => {
    expect(skillProfile('some-unregistered-skill'))
      .toEqual({ pipeline: [], phaseNotes: {}, costEvents: 'cost_events.jsonl' })
  })

  it('answers empty defaults for a prototype key rather than a function off Object', () => {
    // The skill name arrives from a filesystem walk. `REGISTRY['constructor']`
    // on a bare index returns a function, and `.pipeline` on it is undefined —
    // which then throws two frames down inside a route handler.
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(skillProfile(key), key).toEqual({ pipeline: [], phaseNotes: {}, costEvents: 'cost_events.jsonl' })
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
    const result = spawnSync(process.execPath, [join(TOOL_ROOT, 'server.mjs'), '--nope'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/Unknown option/)
  })
})

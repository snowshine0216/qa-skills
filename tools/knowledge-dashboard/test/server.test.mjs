import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'
import { startServer } from '../server.mjs'
import { createDashboardRoots } from '../lib/dashboardRoots.mjs'
import { appendFeedback } from '../lib/feedbackStore.mjs'
import { definitionDigest } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationCaseDefinition.mjs'
import { createFixtureEvaluationAdapter } from '../lib/evalRunAdapter.mjs'
import { createEvaluationPromotionApplyAttempt } from '../../../skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationPromotionApplyAttempt.mjs'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

const cliAdapterState = vi.hoisted(() => ({ createArgs: [], discoveries: [], starts: [], discoveryRows: null, discoveryError: null }))
const fixtureAdapterState = vi.hoisted(() => ({ gate: null, entered: null }))

vi.mock('../lib/syncRunAdapter.mjs', async importOriginal => {
  const actual = await importOriginal()
  return {
    ...actual,
    createFixtureSyncAdapter: vi.fn((...args) => {
      const start = actual.createFixtureSyncAdapter(...args)
      return async input => {
        fixtureAdapterState.entered?.()
        if (fixtureAdapterState.gate) await fixtureAdapterState.gate
        return start(input)
      }
    }),
    createCliSyncAdapter: vi.fn(args => {
      cliAdapterState.createArgs.push(args)
      return {
        discover: async () => {
          cliAdapterState.discoveries.push(true)
          if (cliAdapterState.discoveryError) throw cliAdapterState.discoveryError
          return cliAdapterState.discoveryRows ?? [
            { source_id: 'cqt-feature-qa', release: '26.07', target_key: 'cqt-feature-qa::26.07', page_id: 'release-2607', title: '26.07' },
            { source_id: 'cqt-feature-qa', release: '26.08', target_key: 'cqt-feature-qa::26.08', page_id: 'release-2608', title: '26.08' },
          ]
        },
        start: async input => {
          cliAdapterState.starts.push(input)
          return { status: 'awaiting-review', items: [] }
        },
      }
    }),
  }
})

const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
let server
let baseUrl
let stateRoot

beforeAll(async () => {
  stateRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-server-'))
  const baseRoots = createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot })
  const roots = Object.freeze({
    ...baseRoots, stateRoot, syncRoot: join(stateRoot, 'sync'),
    evaluationRoot: join(stateRoot, 'absent-evaluation'),
  })
  server = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})
afterAll(async () => {
  await new Promise(resolveClose => server.close(resolveClose))
  rmSync(stateRoot, { recursive: true, force: true })
})
afterEach(() => {
  cliAdapterState.createArgs.splice(0)
  cliAdapterState.discoveries.splice(0)
  cliAdapterState.starts.splice(0)
  cliAdapterState.discoveryRows = null
  cliAdapterState.discoveryError = null
  fixtureAdapterState.gate = null
  fixtureAdapterState.entered = null
})

const json = async (path, options) => {
  const response = await fetch(`${baseUrl}${path}`, options)
  return { response, body: await response.json() }
}

const legacyFeedbackHash = payload => `sha256:${createHash('sha256').update(JSON.stringify(payload, Object.keys(payload).sort())).digest('hex')}`

const appendCompleteApplyAttempt = async promotion => {
  const canonicalStateRoot = realpathSync(stateRoot)
  const targetRoot = join(canonicalStateRoot, 'operator-feature-worktree')
  const prepared = {
    promotion_id: promotion.promotion_id, promotion_digest: promotion.promotion_digest,
    canonical_target_root: targetRoot, branch: 'feature/dashboard-route-reconcile',
    target_file: join(targetRoot, 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase0-retrieval.json'),
    base_digest: `sha256:${'4'.repeat(64)}`, original_digest: `sha256:${'4'.repeat(64)}`,
    resulting_digest: `sha256:${'5'.repeat(64)}`,
    resulting_definition_digest: promotion.definition_digest,
  }
  const attempt = await createEvaluationPromotionApplyAttempt({ stateRoot: canonicalStateRoot, prepared })
  const lease = { assertOwned: async () => {} }
  for (const phase of ['prepared', 'worktree-written', 'complete']) await attempt.append(phase, lease)
  return { attempt, prepared }
}

const appendPreparedApplyAttempt = async (root, promotion) => {
  const canonicalRoot = realpathSync(root)
  const targetRoot = join(canonicalRoot, 'operator-feature-worktree')
  const prepared = {
    promotion_id: promotion.promotion_id, promotion_digest: promotion.promotion_digest,
    canonical_target_root: targetRoot, branch: 'feature/dashboard-route-reconcile',
    target_file: join(targetRoot, 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/cases/phase0-retrieval.json'),
    base_digest: `sha256:${'4'.repeat(64)}`, original_digest: `sha256:${'4'.repeat(64)}`,
    resulting_digest: `sha256:${'5'.repeat(64)}`,
    resulting_definition_digest: promotion.definition_digest,
  }
  const attempt = await createEvaluationPromotionApplyAttempt({ stateRoot: join(canonicalRoot, 'state'), prepared })
  await attempt.append('prepared', { assertOwned: async () => {} })
  return attempt
}

const feedbackRecords = [
  ['processed', 'reviewed'], ['needs-review', 'staged'], ['draft', 'draft'],
  ['rejected', 'rejected'], ['unknown-status', 'unexpected-status'], ['missing-status'],
].map(([artifact_id, status]) => ({
  artifact_id, kind: 'live-article', path: `domain/${artifact_id}.md`,
  title: `${artifact_id} feedback fixture`, ...(status ? { status } : {}),
}))

const startFeedbackFixture = async (serverOptions = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-feedback-'))
  const knowledgeRoot = join(root, 'knowledge')
  mkdirSync(join(knowledgeRoot, 'inventory'), { recursive: true })
  mkdirSync(join(knowledgeRoot, 'domain'), { recursive: true })
  mkdirSync(join(knowledgeRoot, 'glossary'), { recursive: true })
  writeFileSync(join(knowledgeRoot, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts: feedbackRecords }))
  for (const record of feedbackRecords) writeFileSync(join(knowledgeRoot, record.path), `feedback fixture ${record.artifact_id}\n`)
  writeFileSync(join(knowledgeRoot, 'glossary', 'company-abbreviations.json'), JSON.stringify({ schema_version: 1, entries: [] }))
  const roots = Object.freeze({
    ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }), knowledgeRoot,
    stateRoot: join(root, 'state'), syncRoot: join(root, 'state', 'sync'),
    evaluationRoot: join(root, 'state', 'evaluation'),
  })
  const fixtureServer = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture', ...serverOptions })
  return { root, knowledgeRoot, server: fixtureServer, baseUrl: `http://127.0.0.1:${fixtureServer.address().port}` }
}

const startGovernanceFixture = async ({ status = 'needs-review' } = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-governance-'))
  const knowledgeRoot = join(root, 'knowledge')
  mkdirSync(join(knowledgeRoot, 'inventory'), { recursive: true })
  mkdirSync(join(knowledgeRoot, 'domain'), { recursive: true })
  mkdirSync(join(knowledgeRoot, 'glossary'), { recursive: true })
  mkdirSync(join(knowledgeRoot, 'inventory', 'releases'), { recursive: true })
  mkdirSync(join(knowledgeRoot, 'sources', 'cqt-feature-qa'), { recursive: true })
  writeFileSync(join(knowledgeRoot, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts: [{
    artifact_id: 'review:one', kind: 'golden-dataset', status, path: 'domain/review-one.md', title: 'Review one',
  }] }))
  writeFileSync(join(knowledgeRoot, 'inventory', 'releases', '26.08.json'), JSON.stringify({ pages: [] }))
  writeFileSync(join(knowledgeRoot, 'sources', 'cqt-feature-qa', 'manifest.json'), JSON.stringify({
    release: '26.08', snapshot_id: 'sha256:governance-fixture', counts: { frozen_discovered: 0, terminally_accounted: 0, mirrored: 0 }, pages: [],
  }))
  writeFileSync(join(knowledgeRoot, 'domain', 'review-one.md'), 'Review fixture\n')
  writeFileSync(join(knowledgeRoot, 'glossary', 'company-abbreviations.json'), JSON.stringify({ schema_version: 1, entries: [] }))
  const roots = Object.freeze({
    ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }), knowledgeRoot,
    stateRoot: join(root, 'state'), syncRoot: join(root, 'state', 'sync'), evaluationRoot: join(root, 'state', 'evaluation'),
  })
  const fixtureServer = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
  return { root, server: fixtureServer, baseUrl: `http://127.0.0.1:${fixtureServer.address().port}` }
}

const startProjectionBoundaryFixture = async () => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-projection-boundary-'))
  const knowledgeRoot = join(root, 'knowledge')
  const stateRoot = join(root, 'state')
  mkdirSync(join(knowledgeRoot, 'inventory'), { recursive: true })
  mkdirSync(join(knowledgeRoot, 'domain'), { recursive: true })
  mkdirSync(join(knowledgeRoot, 'glossary'), { recursive: true })
  const artifacts = [
    { artifact_id: 'system:current', kind: 'system-file', status: 'current', path: 'inventory/current.json', title: 'Current system marker' },
    { artifact_id: 'domain:future', kind: 'live-article', status: 'future-status', path: 'domain/future.md', title: 'Future status marker' },
  ]
  writeFileSync(join(knowledgeRoot, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts }))
  writeFileSync(join(knowledgeRoot, 'domain', 'future.md'), 'projection boundary marker\n')
  writeFileSync(join(knowledgeRoot, 'glossary', 'company-abbreviations.json'), JSON.stringify({ schema_version: 1, entries: [] }))
  const roots = Object.freeze({
    ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }), knowledgeRoot, stateRoot,
    syncRoot: join(stateRoot, 'sync'), evaluationRoot: join(stateRoot, 'evaluation'),
  })
  const fixtureServer = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
  return { root, stateRoot, server: fixtureServer, baseUrl: `http://127.0.0.1:${fixtureServer.address().port}` }
}

const startEvaluationCaseFixture = async () => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-evaluation-cases-'))
  const caseRoot = join(root, 'cases')
  mkdirSync(caseRoot, { recursive: true })
  const governedRoot = join(repoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'knowledge-corpus', 'cases')
  const phase0 = JSON.parse(readFileSync(join(governedRoot, 'phase0-retrieval.json'), 'utf8'))
  const phase45 = JSON.parse(readFileSync(join(governedRoot, 'phase45-retrieval.json'), 'utf8'))
  writeFileSync(join(caseRoot, 'phase0.json'), JSON.stringify(phase0))
  writeFileSync(join(caseRoot, 'phase45.json'), JSON.stringify(phase45))
  const roots = Object.freeze({
    ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
    stateRoot: join(root, 'state'), syncRoot: join(root, 'state', 'sync'), evaluationRoot: caseRoot,
  })
  const fixtureServer = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
  return {
    root, caseRoot, phase0, phase45, server: fixtureServer,
    baseUrl: `http://127.0.0.1:${fixtureServer.address().port}`,
  }
}

describe('knowledge dashboard API', () => {
  it('preserves unsupported source statuses and fails closed on unsupported projection data', async () => {
    const fixture = await startProjectionBoundaryFixture()
    const request = async (path, options) => {
      const response = await fetch(`${fixture.baseUrl}${path}`, options)
      return { response, body: await response.json() }
    }
    const headers = { 'content-type': 'application/json', origin: fixture.baseUrl }
    try {
      const artifacts = await request('/api/artifacts')
      expect(artifacts.response.status).toBe(200)
      expect(artifacts.body.artifacts).toEqual(expect.arrayContaining([
        expect.objectContaining({ artifact_id: 'system-inventory', status: 'current', searchable: false }),
        expect.objectContaining({ artifact_id: 'domain:future', status: 'future-status', searchable: false }),
      ]))
      const retrieval = await request('/api/retrieval-lab', {
        method: 'POST', headers, body: JSON.stringify({ query: 'projection boundary', limit: 20 }),
      })
      expect(retrieval.response.status).toBe(200)
      expect(retrieval.body.results).toEqual([])

      const projectionPath = join(fixture.stateRoot, 'review-state', 'current.json')
      mkdirSync(join(fixture.stateRoot, 'review-state'), { recursive: true })
      writeFileSync(projectionPath, JSON.stringify({ schema_version: 99, records: [] }))
      const unsupportedSchema = await request('/api/artifacts')
      expect(unsupportedSchema.response.status).toBe(400)
      expect(unsupportedSchema.body.error).toMatch(/unsupported review-state projection schema/i)

      writeFileSync(projectionPath, JSON.stringify({
        schema_version: 1,
        records: [{ artifact_id: 'domain:future', artifact_digest: artifacts.body.artifacts.find(item => item.artifact_id === 'domain:future').digest, projected_status: 'future-projected-status' }],
      }))
      const unsupportedStatus = await request('/api/artifacts')
      expect(unsupportedStatus.response.status).toBe(400)
      expect(unsupportedStatus.body.error).toMatch(/unsupported projected status/i)
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('exposes deterministic Review Center projections and summary attention counts', async () => {
    const summary = await json('/api/summary')
    const fixture = await startGovernanceFixture()
    const fixtureJson = async (path, options) => {
      const response = await fetch(`${fixture.baseUrl}${path}`, options)
      return { response, body: await response.json() }
    }
    const headers = { 'content-type': 'application/json', origin: fixture.baseUrl }
    try {
      const preview = await fixtureJson('/api/artifacts/review%3Aone/preview')
      const review = await fixtureJson('/api/artifacts/review%3Aone/reviews', {
        method: 'POST', headers, body: JSON.stringify({
          action: 'request-changes', actor: 'qa-owner', comment: 'Correct the source.',
          expected_digest: preview.body.digest, expected_status: preview.body.status, request_id: 'review-center-route',
        }),
      })
      const feedback = await fixtureJson('/api/feedback', {
        method: 'POST', headers, body: JSON.stringify({
          request_id: randomUUID(), artifact_id: 'review:one', artifact_digest: preview.body.digest,
          reviewer: 'qa-owner', note: 'Keep the source link.',
        }),
      })
      const center = await fixtureJson('/api/review-center')
      const feedbackRows = await fixtureJson('/api/review-center/feedback?artifact_id=review%3Aone')
      const decisions = await fixtureJson('/api/review-center/decisions?status=Changes%20requested')

      expect(review.response.status).toBe(201)
      expect(feedback.response.status).toBe(201)
      expect((await fixtureJson('/api/artifacts')).body.artifacts.find(row => row.artifact_id === 'review:one')).toMatchObject({
        status: 'changes-requested', searchable: false, latest_reason: 'Correct the source.',
      })
      expect(center.response.status).toBe(200)
      expect(center.body).toMatchObject({
        queue: [expect.objectContaining({ artifact_id: 'review:one', visible_status: 'Changes requested', current: true })],
        feedback: [expect.objectContaining({ event_id: feedback.body.event.event_id, current: true })],
        decisions: [expect.objectContaining({ event_id: review.body.event.event_id, current: true })],
        counts: expect.objectContaining({ 'Changes requested': 1 }), attention_count: 1,
        roots: expect.objectContaining({ state_root: expect.any(String) }),
      })
      expect(feedbackRows.body.feedback).toEqual([expect.objectContaining({ event_id: feedback.body.event.event_id })])
      expect(decisions.body.decisions).toEqual([expect.objectContaining({ event_id: review.body.event.event_id })])
      expect(summary.response.status).toBe(200)
      expect(summary.body.counts).toMatchObject({ attention_count: expect.any(Number) })
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('uses one matching projection for summary counts and retrieval-feedback eligibility', async () => {
    const fixture = await startGovernanceFixture({ status: 'draft' })
    const request = async (path, options) => {
      const response = await fetch(`${fixture.baseUrl}${path}`, options)
      return { response, body: await response.json() }
    }
    const headers = { 'content-type': 'application/json', origin: fixture.baseUrl }
    try {
      const before = await request('/api/retrieval-lab', {
        method: 'POST', headers, body: JSON.stringify({ query: 'Review fixture', limit: 5 }),
      })
      const selected = before.body.results[0]
      expect(selected).toMatchObject({ artifact_id: 'review:one', status: 'draft' })

      const artifact = (await request('/api/artifacts')).body.artifacts.find(item => item.artifact_id === 'review:one')
      const projectionPath = join(fixture.root, 'state', 'review-state', 'current.json')
      mkdirSync(join(fixture.root, 'state', 'review-state'), { recursive: true })
      writeFileSync(projectionPath, JSON.stringify({ schema_version: 1, records: [{
        artifact_id: artifact.artifact_id, artifact_digest: artifact.digest, projected_status: 'rejected',
      }] }))

      const summary = await request('/api/summary')
      expect(summary.response.status).toBe(200)
      expect(summary.body.counts).toMatchObject({ Rejected: 1, Draft: 0, attention_count: 0 })
      const after = await request('/api/retrieval-lab', {
        method: 'POST', headers, body: JSON.stringify({ query: 'Review fixture', limit: 5 }),
      })
      expect(after.body.results).toEqual([])
      const feedback = await request('/api/retrieval-feedback', {
        method: 'POST', headers, body: JSON.stringify({
          request_id: randomUUID(), query: before.body.query, limit: before.body.limit, rank: 1,
          result_id: selected.artifact_id, result_digest: selected.digest, reviewer: 'qa-owner', note: 'Rejected rows cannot receive retrieval feedback.',
        }),
      })
      expect(feedback.response.status).toBe(409)
      expect(feedback.body).toMatchObject({ code: 'RETRIEVAL_RESULT_STALE' })

      writeFileSync(projectionPath, JSON.stringify({ schema_version: 1, records: [{
        artifact_id: artifact.artifact_id, artifact_digest: artifact.digest, projected_status: 'future-projected-status',
      }] }))
      const invalid = await request('/api/summary')
      expect(invalid.response.status).toBe(400)
      expect(invalid.body.error).toMatch(/unsupported projected status/i)
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('lists Golden Plans separately from retrieval evaluations', async () => {
    const result = await json('/api/golden-plans')

    expect(result.response.status).toBe(200)
    expect(result.body).toMatchObject({
      cases: expect.arrayContaining([expect.objectContaining({
        case_id: 'BCVE-6124', attachment_roots: 1, terminal_nodes: 212,
      })]),
      skips: expect.any(Array),
      comparison: { state: 'unavailable' },
    })
    expect(result.body).not.toHaveProperty('runs')
  })

  it('returns one Golden Plan with only unavailable comparison semantics', async () => {
    const result = await json('/api/golden-plans/BCVE-6124')

    expect(result.response.status).toBe(200)
    expect(result.body).toMatchObject({
      case: { case_id: 'BCVE-6124' },
      origin: expect.objectContaining({ manifest_path: expect.any(String) }),
      purpose: expect.objectContaining({ used_for: expect.any(String), not_used_for: expect.any(String) }),
      components: expect.arrayContaining([expect.objectContaining({
        name: 'case.json', state: 'available', media_type: 'application/json',
        parse: { status: 'valid' }, truncated: false,
      })]),
    })
    expect(result.body).not.toHaveProperty('comparison')
    expect(JSON.stringify(result.body)).not.toMatch(/"(?:pass|fail|score|run|replay|comparator)"/)
  })

  it('registers readable Golden components as bounded, confined references', async () => {
    const detail = await json('/api/golden-plans/BCVE-6124')
    const component = detail.body.components.find(item => item.name === 'case.json')

    expect(component.reference_id).toMatch(/^ref:[a-f0-9]{24}$/)
    expect(component).not.toHaveProperty('content_type')
    const preview = await json(`/api/references/${encodeURIComponent(component.reference_id)}?length=8`)
    expect(preview.response.status).toBe(200)
    expect(preview.body).toMatchObject({
      id: component.reference_id, path: `${detail.body.case.path}/case.json`,
      content_type: 'application/json', complete: false, bytes: 8,
    })
    expect(preview.body.content.length).toBe(8)
  })

  it('returns the stable unknown Golden Plan envelope', async () => {
    const result = await json('/api/golden-plans/BCIN-8038')

    expect(result.response.status).toBe(404)
    expect(result.body).toEqual({ error: 'Unknown Golden Plan case "BCIN-8038"' })
  })

  it('does not register missing Golden components as references', async () => {
    const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-golden-'))
    const manifestPath = join(root, 'golden-plans.json')
    mkdirSync(join(root, 'candidates', 'GOLD-1'), { recursive: true })
    writeFileSync(manifestPath, JSON.stringify({
      schema_version: 2,
      cases: [{ case_id: 'GOLD-1', path: 'candidates/GOLD-1', status: 'candidate', source_kind: 'xmindmark' }],
      skips: [],
    }))
    writeFileSync(join(root, 'candidates', 'GOLD-1', 'case.json'), '{"case_id":"GOLD-1"}\n')
    const fixtureServer = await startServer({
      testRoots: createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }), port: 0, syncMode: 'fixture',
      goldenPlanOptions: { manifestPath, repoRoot: root },
    })
    try {
      const response = await fetch(`http://127.0.0.1:${fixtureServer.address().port}/api/golden-plans/GOLD-1`)
      const detail = await response.json()
      const missing = detail.components.find(item => item.name === 'coverage-obligations.json')
      const readable = detail.components.find(item => item.name === 'case.json')

      expect(response.status).toBe(200)
      expect(missing).toEqual({
        state: 'missing', name: 'coverage-obligations.json', media_type: 'application/json',
        digest: null, total_bytes: null, content: null, truncated: false,
        parse: { status: 'unavailable', reason: 'missing' }, reference_id: null,
        error: 'Missing Golden Plan component "coverage-obligations.json"',
      })
      expect(readable.reference_id).toMatch(/^ref:[a-f0-9]{24}$/)
    } finally {
      await new Promise(resolveClose => fixtureServer.close(resolveClose))
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('reports strict root-discovery startup failure without an unhandled rejection', () => {
    const childEnv = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => name !== 'QA_SKILLS_MAIN_ROOT'),
    )
    const result = spawnSync(process.execPath, [join(repoRoot, 'tools', 'knowledge-dashboard', 'server.mjs')], {
      cwd: tmpdir(),
      encoding: 'utf8',
      env: Object.freeze({ ...childEnv, PATH: '' }),
      timeout: NODE_TIMEOUT_MS,
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Knowledge dashboard failed to start: MAIN_WORKTREE_ROOT_UNRESOLVED')
    expect(result.stderr).not.toContain('UnhandledPromiseRejection')
  })

  it('serves only the explicit static asset allowlist with the existing CSP', async () => {
    const staticAssets = [
      'index.html', 'app.js', 'api.js', 'render.js', 'styles.css',
      'theme-bootstrap.js', 'theme.js', 'theme.css', 'viewState.js',
      'renderShared.js', 'renderInventory.js', 'renderEvidence.js', 'renderSync.js', 'renderGovernance.js', 'reviewCenterPresentation.js',
      'reviewCenterInlineState.js', 'reviewCenterPreviewController.js', 'reviewCenterSubmissionController.js',
    ]
    const csp = "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"

    for (const asset of staticAssets) {
      const response = await fetch(`${baseUrl}/${asset}`)
      expect(response.status).toBe(200)
      expect(response.headers.get('content-security-policy')).toBe(csp)
    }

    expect((await fetch(`${baseUrl}/unlisted.js`)).status).toBe(404)
  })

  it('returns real inventory and an optional empty evaluation state with root provenance', async () => {
    const summary = await json('/api/summary')
    expect(summary.body.counts).toMatchObject({ releases: 1, pages: 17, artifacts: 74 })
    expect(summary.body.evaluation_state).toBe('not-run')
    expect(summary.body.roots).toMatchObject({ code_root: repoRoot, main_root: repoRoot, evaluation_root: join(stateRoot, 'absent-evaluation') })
    expect((await json('/api/releases/26.08')).body.pages).toHaveLength(17)
    expect((await json('/api/artifacts')).body.artifacts).toHaveLength(75)
    expect((await json('/api/eval-runs')).body).toEqual({ state: 'not-run', runs: [], diagnostics: [] })
    const page = await fetch(baseUrl)
    expect(page.headers.get('content-security-policy')).toContain("default-src 'self'")
  })

  it('exposes every configured source/release partition through summary and releases', async () => {
    const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-partitions-'))
    const partition = join(root, 'strategy-knowledge', 'confluence-sync', 'staging', 'cqt-feature-qa', '26.07')
    mkdirSync(join(root, 'strategy-knowledge', 'confluence-sync', 'staging', 'cqt-feature-qa', 'operator-notes'), { recursive: true })
    mkdirSync(join(partition, 'inventory', 'releases'), { recursive: true })
    mkdirSync(join(partition, 'staging'), { recursive: true })
    mkdirSync(join(partition, 'feedback'), { recursive: true })
    writeFileSync(join(partition, 'feedback', 'events.jsonl'), '')
    writeFileSync(join(partition, 'partition.md'), '---\nstatus: draft\n---\n\npartition artifact body')
    writeFileSync(join(partition, 'manifest.json'), JSON.stringify({ release: '26.07', snapshot_id: 'snapshot-26.07', counts: { frozen_discovered: 1, terminally_accounted: 1, mirrored: 1 }, pages: [{ page_id: '2607', title: 'BCIN-2607', attachments: [] }] }))
    writeFileSync(join(partition, 'inventory', 'releases', '26.07.json'), JSON.stringify({ pages: [{ page_id: '2607', title: 'BCIN-2607', attachment_status: { unresolved: 0, xmind: 0 } }] }))
    writeFileSync(join(partition, 'inventory', 'artifacts.json'), JSON.stringify({ artifacts: [{
      artifact_id: 'cqt-feature-qa:26.07:article:partition', kind: 'live-article', status: 'draft',
      path: 'partition.md', title: 'Partition article', source_id: 'cqt-feature-qa', release: '26.07',
    }] }))
    writeFileSync(join(partition, 'inventory', 'lineage.json'), JSON.stringify({ edges: [] }))
    const roots = Object.freeze({ ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }), outputRoot: root, stateRoot: join(root, 'state'), syncRoot: join(root, 'sync'), evaluationRoot: join(root, 'evaluation') })
    const isolated = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
    try {
      const isolatedUrl = `http://127.0.0.1:${isolated.address().port}`
      const releases = await fetch(`${isolatedUrl}/api/releases`).then(response => response.json())
      const summary = await fetch(`${isolatedUrl}/api/summary`).then(response => response.json())
      expect(releases.releases.map(item => [item.source_id, item.release])).toEqual([['cqt-feature-qa', '26.07'], ['cqt-feature-qa', '26.08']])
      expect(summary.counts.releases).toBe(2)
      expect(summary.counts.pages).toBe(18)
      expect(summary.counts.artifacts).toBe(75)
      expect((await fetch(`${isolatedUrl}/api/releases/cqt-feature-qa/26.07`)).status).toBe(200)
      const artifacts = await fetch(`${isolatedUrl}/api/artifacts`).then(response => response.json())
      const partitionArtifact = artifacts.artifacts.find(item => item.artifact_id === 'cqt-feature-qa:26.07:article:partition')
      expect(partitionArtifact).toBeDefined()
      expect(partitionArtifact).not.toHaveProperty('root')
      const preview = await fetch(`${isolatedUrl}/api/artifacts/${encodeURIComponent(partitionArtifact.artifact_id)}/preview`).then(response => response.json())
      expect(preview.content).toBe('---\nstatus: draft\n---\n\npartition artifact body')
      expect(preview).toMatchObject({
        rendered_content: '<hr>\n<h2>status: draft</h2>\n<p>partition artifact body</p>\n', rendered_format: 'markdown', rendered_notice: null,
      })
      const reference = partitionArtifact.references[0].reference_id
      expect((await fetch(`${isolatedUrl}/api/references/${encodeURIComponent(reference)}`)).status).toBe(200)
    } finally {
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('returns the exact candidate publication preview only for staging proposals', async () => {
    const artifacts = (await json('/api/artifacts')).body.artifacts
    const proposal = artifacts.find(item => item.kind === 'staging-proposal')
    const proposalPreview = (await json(`/api/artifacts/${encodeURIComponent(proposal.artifact_id)}/preview`)).body
    const live = artifacts.find(item => item.kind === 'live-article')
    const livePreview = (await json(`/api/artifacts/${encodeURIComponent(live.artifact_id)}/preview`)).body

    expect(proposalPreview.promotion_preview).toMatchObject({
      target_path: expect.stringMatching(/\.md$/),
      candidate_content: expect.any(String),
      candidate_digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
      body_source: expect.stringMatching(/^body-(path|preview)$/),
    })
    expect(livePreview).not.toHaveProperty('promotion_preview')
  })

  it('keeps inventory available when evaluation storage is unreadable', async () => {
    const evaluationRoot = join(stateRoot, 'evaluation-file')
    writeFileSync(evaluationRoot, 'not a directory')
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: join(stateRoot, 'unreadable-state'),
      syncRoot: join(stateRoot, 'unreadable-sync'),
      evaluationRoot,
    })
    const isolated = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
    try {
      const response = await fetch(`http://127.0.0.1:${isolated.address().port}/api/summary`)
      const body = await response.json()
      expect(response.status).toBe(200)
      expect(body.evaluation_state).toBe('error')
      expect(body.evaluation_diagnostics).toEqual([expect.objectContaining({ code: 'EVAL_ROOT_UNREADABLE' })])
      expect(body.counts.artifacts).toBe(74)
    } finally {
      await new Promise(resolveClose => isolated.close(resolveClose))
    }
  })

  it('returns valid promotion siblings and diagnostics from the promotions route', async () => {
    const fixture = await startEvaluationCaseFixture()
    const promotionsRoot = join(fixture.root, 'state', 'evaluation-promotions', 'promotions')
    const fixturesRoot = join(repoRoot, 'tools', 'knowledge-dashboard', 'test', 'fixtures', 'evaluation-promotions')
    const full = JSON.parse(readFileSync(join(fixturesRoot, 'v1-full-packet.json'), 'utf8'))
    const compact = JSON.parse(readFileSync(join(fixturesRoot, 'v1-semantic-compact.json'), 'utf8'))
    writeFileSync(join(promotionsRoot, 'historical-full.json'), JSON.stringify(full))
    writeFileSync(join(promotionsRoot, 'historical-compact.json'), JSON.stringify(compact))
    writeFileSync(join(promotionsRoot, 'broken-record.json'), JSON.stringify({ ...full, promotion_id: undefined }))
    try {
      const response = await fetch(`${fixture.baseUrl}/api/evaluation-promotions`)
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(body).toMatchObject({
        promotions: [{ promotion_id: 'historical-compact' }, { promotion_id: 'historical-full' }],
        diagnostics: [{ promotion_id: null, source_id: 'broken-record', code: 'INVALID_PERSISTED_PROMOTION' }],
      })
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('returns a valid historical sibling and orphaned-attempt diagnostic from the promotions route', async () => {
    const fixture = await startEvaluationCaseFixture()
    const promotionsRoot = join(fixture.root, 'state', 'evaluation-promotions', 'promotions')
    const fixturesRoot = join(repoRoot, 'tools', 'knowledge-dashboard', 'test', 'fixtures', 'evaluation-promotions')
    const full = JSON.parse(readFileSync(join(fixturesRoot, 'v1-full-packet.json'), 'utf8'))
    const compact = JSON.parse(readFileSync(join(fixturesRoot, 'v1-semantic-compact.json'), 'utf8'))
    writeFileSync(join(promotionsRoot, 'historical-full.json'), JSON.stringify(full))
    writeFileSync(join(promotionsRoot, 'historical-compact.json'), JSON.stringify(compact))
    const attempt = await appendPreparedApplyAttempt(fixture.root, full)
    writeFileSync(join(promotionsRoot, 'historical-full.json'), JSON.stringify({
      ...full,
      definition_delta: {
        ...full.definition_delta,
        proposed: { ...full.definition_delta.proposed, query: 'tampered historical query' },
      },
    }))
    try {
      const response = await fetch(`${fixture.baseUrl}/api/evaluation-promotions`)
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(body).toEqual({
        promotions: [expect.objectContaining({
          promotion_id: 'historical-compact', evidence_schema: 'v1-semantic-compact',
          application_state: 'not-enabled', apply_attempt: null,
        })],
        diagnostics: [
          expect.objectContaining({
            promotion_id: 'historical-full', source_id: 'historical-full',
            code: 'INVALID_PERSISTED_PROMOTION',
          }),
          expect.objectContaining({
            promotion_id: 'historical-full', source_id: attempt.identity.attempt_id,
            code: 'INVALID_PERSISTED_APPLY_ATTEMPT',
          }),
        ],
      })
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('returns the classified evaluation error when the promotions directory is unreadable', async () => {
    const fixture = await startEvaluationCaseFixture()
    const promotionsRoot = join(fixture.root, 'state', 'evaluation-promotions', 'promotions')
    rmSync(promotionsRoot, { recursive: true, force: true })
    writeFileSync(promotionsRoot, 'not a directory')
    try {
      const response = await fetch(`${fixture.baseUrl}/api/evaluation-promotions`)
      const body = await response.json()

      expect(response.status).toBe(500)
      expect(body.error).toMatchObject({
        code: 'EVALUATION_PERSISTENCE_FAILED',
        details: { reason: expect.stringMatching(/not a directory/i) },
      })
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('rejects unknown retrieval-lab fields instead of treating them as filesystem or command input', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const result = await json('/api/retrieval-lab', { method: 'POST', headers, body: JSON.stringify({
      run_id: 's6/all-1', case_id: 'P0-document-object', root_page_id: '4895441192',
    }) })
    expect(result.response.status).toBe(400)
  })

  it('runs arbitrary retrieval only over Published and Draft inventory', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const result = await json('/api/retrieval-lab', { method: 'POST', headers, body: JSON.stringify({ query: 'session timeout handling', limit: 10 }) })
    expect(result.response.status).toBe(200)
    expect(result.body).toMatchObject({ query: 'session timeout handling', limit: 10 })
    expect(result.body.results[0]).toMatchObject({ path: expect.stringContaining('session-timeout'), digest: expect.stringMatching(/^sha256:/), matches: expect.any(Array) })
    expect(result.body.results.every(item => item.category !== 'system' && ['published', 'draft'].includes(item.status))).toBe(true)
  })

  it('requires retrieval feedback text, preserves ranking, and appends one Activity event', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const search = () => json('/api/retrieval-lab', { method: 'POST', headers, body: JSON.stringify({ query: 'session timeout handling', limit: 5 }) })
    const before = (await search()).body
    const result = before.results[0]
    const feedback = (note, requestId = randomUUID()) => ({ request_id: requestId, query: before.query, limit: before.limit, rank: 1, result_id: result.artifact_id, result_digest: result.digest, reviewer: 'operator', note })
    const invalid = await json('/api/retrieval-feedback', { method: 'POST', headers, body: JSON.stringify(feedback(' ')) })
    expect(invalid.response.status).toBe(400)
    expect(invalid.body).toMatchObject({ code: 'INVALID_RETRIEVAL_FEEDBACK' })
    const input = feedback('Expected session filtering first.')
    const saved = await json('/api/retrieval-feedback', { method: 'POST', headers, body: JSON.stringify(input) })
    expect(saved.response.status).toBe(201)
    expect(saved.body).toMatchObject({ disposition: 'created', feedback: { query: before.query, note: 'Expected session filtering first.', selected_result: { artifact_id: result.artifact_id, excerpt: expect.any(String) } } })
    const replay = await json('/api/retrieval-feedback', { method: 'POST', headers, body: JSON.stringify(input) })
    expect(replay.response.status).toBe(200)
    expect(replay.body.disposition).toBe('existing')
    const ledger = await json('/api/retrieval-feedback')
    expect(ledger.body).toMatchObject({ entries: [expect.objectContaining({ request_id: input.request_id })], diagnostics: [] })
    expect((await search()).body).toEqual(before)
    const events = (await json('/api/journey')).body.events.filter(event => event.type === 'retrieval.feedback')
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ artifact_id: result.artifact_id, application_state: 'not-applied' })
  })

  it('returns only Retrieval diagnostics from a mixed shared feedback ledger', async () => {
    const fixture = await startFeedbackFixture()
    const headers = { 'content-type': 'application/json', origin: fixture.baseUrl }
    const request = (path, options) => fetch(`${fixture.baseUrl}${path}`, options).then(async response => ({ response, body: await response.json() }))
    try {
      const search = await request('/api/retrieval-lab', { method: 'POST', headers, body: JSON.stringify({ query: 'feedback fixture', limit: 5 }) })
      const selected = search.body.results[0]
      const feedbackRoot = join(fixture.root, 'state', 'feedback')
      await appendFeedback(feedbackRoot, { action: 'approve', event_id: 'feedback:approval', artifact_id: 'draft', artifact_digest: `sha256:${'a'.repeat(64)}`, reviewer: 'qa-owner' }, { now: '2026-08-07T00:00:00.000Z' })
      await appendFeedback(feedbackRoot, { action: 'feedback', event_id: 'feedback:artifact', request_id: randomUUID(), artifact_id: 'draft', artifact_digest: `sha256:${'a'.repeat(64)}`, reviewer: 'qa-owner', note: 'ordinary artifact feedback' }, { now: '2026-08-07T00:00:01.000Z' })
      const saved = await request('/api/retrieval-feedback', { method: 'POST', headers, body: JSON.stringify({
        request_id: randomUUID(), query: search.body.query, limit: search.body.limit, rank: 1, result_id: selected.artifact_id,
        result_digest: selected.digest, reviewer: 'qa-owner', note: 'retrieval feedback',
      }) })
      const malformed = {
        schema_version: 1, event_id: 'feedback:malformed-retrieval', action: 'feedback', artifact_id: selected.artifact_id,
        artifact_digest: selected.digest, reviewer: 'qa-owner', note: 'broken retrieval feedback', created_at: '2026-08-07T00:00:02.000Z',
        query: ' ', result_id: selected.artifact_id, request_id: null, previous_hash: saved.body.feedback.event_hash, status: 'pending',
      }
      malformed.event_hash = legacyFeedbackHash(malformed)
      appendFileSync(join(feedbackRoot, 'feedback-events.jsonl'), `${JSON.stringify(malformed)}\n`)
      const ledger = await request('/api/retrieval-feedback')
      expect(ledger.response.status).toBe(200)
      expect(ledger.body.entries).toHaveLength(1)
      expect(ledger.body.diagnostics).toEqual([
        expect.objectContaining({ event_id: 'feedback:malformed-retrieval', code: 'INVALID_RETRIEVAL_FEEDBACK' }),
      ])
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('rejects arbitrary sync input and duplicate active starts', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    let release
    const gate = new Promise(resolve => { release = resolve })
    const adapterEntered = new Promise(resolve => { fixtureAdapterState.entered = resolve })
    fixtureAdapterState.gate = gate
    const invalid = await json('/api/sync-runs', { method: 'POST', headers, body: JSON.stringify({ release: '26.08', root_page_id: '123' }) })
    expect(invalid.response.status).toBe(400)
    try {
      const start = await json('/api/sync-runs', { method: 'POST', headers, body: JSON.stringify({ scope: 'all-releases' }) })
      expect(start.response.status).toBe(202)
      await adapterEntered
      const duplicate = await json('/api/sync-runs', { method: 'POST', headers, body: JSON.stringify({ scope: 'all-releases' }) })
      expect(duplicate.response.status).toBe(409)
      release()
      await expect.poll(async () => (await json(`/api/sync-runs/${start.body.run_id}`)).body.status).toBe('awaiting-review')
    } finally { release?.() }
  })

  it('enforces exact scoped-start and empty restart bodies with typed sync errors', async () => {
    const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-sync-contract-'))
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: join(root, 'state'), syncRoot: join(root, 'sync'), evaluationRoot: join(root, 'evaluation'),
    })
    const isolated = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
    const url = `http://127.0.0.1:${isolated.address().port}`
    const request = async (path, body) => {
      const response = await fetch(`${url}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify(body) })
      return { response, body: await response.json() }
    }
    try {
      for (const body of [null, [], {}, { scope: 'all-releases', extra: true }, { scope: 'release' }, { scope: 'release', release: '26.08', extra: true }]) {
        expect((await request('/api/sync-runs', body)).response.status).toBe(400)
      }
      const stale = await request('/api/sync-runs', { scope: 'release', release: '26.99' })
      expect(stale).toMatchObject({ response: { status: 409 }, body: { code: 'STALE_RELEASE_SCOPE' } })
      const started = await request('/api/sync-runs', { scope: 'release', release: '26.08' })
      expect(started).toMatchObject({ response: { status: 202 }, body: { scope: 'release', selected_release: '26.08' } })
      await expect.poll(async () => (await fetch(`${url}/api/sync-runs/${started.body.run_id}`)).json().then(run => run.status)).toBe('awaiting-review')
      for (const action of ['resume', 'retry-failed']) for (const body of [null, [], { ignored: true }]) {
        expect((await request(`/api/sync-runs/${started.body.run_id}/${action}`, body)).response.status).toBe(400)
      }
      const noEligible = await request(`/api/sync-runs/${started.body.run_id}/retry-failed`, {})
      expect(noEligible).toMatchObject({ response: { status: 409 }, body: { code: 'NO_ELIGIBLE_SYNC_TARGETS' } })
    } finally {
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('maps discovery and duplicate target failures to their public 502 envelopes', async () => {
    const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-sync-errors-'))
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: join(root, 'state'), syncRoot: join(root, 'sync'), evaluationRoot: join(root, 'evaluation'),
    })
    const isolated = await startServer({ testRoots: roots, port: 0, syncMode: 'cli' })
    const url = `http://127.0.0.1:${isolated.address().port}`
    const start = async () => {
      const response = await fetch(`${url}/api/sync-runs`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ scope: 'all-releases' }) })
      return { response, body: await response.json() }
    }
    try {
      cliAdapterState.discoveryError = Object.assign(new Error('offline'), { code: 'SYNC_DISCOVERY_FAILED' })
      expect(await start()).toMatchObject({ response: { status: 502 }, body: { code: 'SYNC_DISCOVERY_FAILED' } })
      cliAdapterState.discoveryError = null
      cliAdapterState.discoveryRows = []
      expect(await start()).toMatchObject({ response: { status: 409 }, body: { code: 'NO_SYNC_TARGETS' } })
      cliAdapterState.discoveryRows = [
        { source_id: 'cqt-feature-qa', release: '26.08' },
        { source_id: 'cqt-feature-qa', release: '26.08' },
      ]
      expect(await start()).toMatchObject({ response: { status: 502 }, body: { code: 'DUPLICATE_SYNC_TARGET' } })
    } finally {
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('passes full configured sources to production discovery and keeps the POST scope exact', async () => {
    const isolatedRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-cli-discovery-'))
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: join(isolatedRoot, 'state'), syncRoot: join(isolatedRoot, 'sync'),
      evaluationRoot: join(isolatedRoot, 'evaluation'),
    })
    const isolated = await startServer({ testRoots: roots, port: 0, syncMode: 'cli' })
    const isolatedUrl = `http://127.0.0.1:${isolated.address().port}`
    const headers = { 'content-type': 'application/json', origin: isolatedUrl }
    try {
      const started = await (async () => {
        const response = await fetch(`${isolatedUrl}/api/sync-runs`, {
          method: 'POST', headers, body: JSON.stringify({ scope: 'all-releases' }),
        })
        return { response, body: await response.json() }
      })()

      expect(started.response.status).toBe(202)
      expect(started.body.targets).toEqual([
        expect.objectContaining({ source_id: 'cqt-feature-qa', release: '26.07', page_id: 'release-2607', title: '26.07', target_key: 'cqt-feature-qa::26.07' }),
        expect.objectContaining({ source_id: 'cqt-feature-qa', release: '26.08', page_id: 'release-2608', title: '26.08', target_key: 'cqt-feature-qa::26.08' }),
      ])
      expect(cliAdapterState.discoveries).toHaveLength(1)
      expect(cliAdapterState.createArgs).toEqual([{
        roots,
        sources: [expect.objectContaining({
          id: 'cqt-feature-qa', root_page_id: '4895441192', release_folder_pattern: expect.any(String),
        })],
      }])
    } finally {
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(isolatedRoot, { recursive: true, force: true })
    }
  })

  it('releases the operation lease before publishing terminal state', async () => {
    const isolatedRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-lease-order-'))
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: isolatedRoot,
      syncRoot: join(isolatedRoot, 'sync'),
      evaluationRoot: join(isolatedRoot, 'evaluation'),
    })
    const isolated = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
    const isolatedUrl = `http://127.0.0.1:${isolated.address().port}`
    const isolatedJson = async (path, options) => {
      const response = await fetch(`${isolatedUrl}${path}`, options)
      return { response, body: await response.json() }
    }
    const headers = { 'content-type': 'application/json', origin: isolatedUrl }
    try {
      for (let index = 0; index < 20; index += 1) {
        const sync = await isolatedJson('/api/sync-runs', { method: 'POST', headers, body: JSON.stringify({ scope: 'all-releases' }) })
        expect(sync.response.status).toBe(202)
        await expect.poll(async () => (await isolatedJson(`/api/sync-runs/${sync.body.run_id}`)).body.status).toBe('awaiting-review')

        const evaluation = await isolatedJson('/api/evaluation-jobs', { method: 'POST', headers, body: JSON.stringify({ suite: 'phase0' }) })
        expect(evaluation.response.status).toBe(202)
        await expect.poll(async () => (await isolatedJson(`/api/evaluation-jobs/${evaluation.body.run_id}`)).body.status).toBe('completed')
      }
    } finally {
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(isolatedRoot, { recursive: true, force: true })
    }
  }, 30_000)

  it('starts one allowlisted offline evaluation and reconnects to durable progress', async () => {
    const isolatedRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-evaluation-job-'))
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: join(isolatedRoot, 'state'), syncRoot: join(isolatedRoot, 'state', 'sync'),
      evaluationRoot: join(isolatedRoot, 'evaluation'),
    })
    let release
    const fixtureAdapter = createFixtureEvaluationAdapter({ delay: 0 })
    const adapter = async input => {
      await new Promise(resolveRun => { release = resolveRun })
      return fixtureAdapter(input)
    }
    const isolated = await startServer({
      testRoots: roots, port: 0, syncMode: 'fixture', evaluationJobOptions: { adapter },
    })
    const isolatedUrl = `http://127.0.0.1:${isolated.address().port}`
    const isolatedJson = async (path, options) => {
      const response = await fetch(`${isolatedUrl}${path}`, options)
      return { response, body: await response.json() }
    }
    const headers = { 'content-type': 'application/json', origin: isolatedUrl }
    try {
      const invalid = await isolatedJson('/api/evaluation-jobs', { method: 'POST', headers, body: JSON.stringify({ suite: 'admission' }) })
      expect(invalid.response.status).toBe(400)
      for (const suite of ['all', 'golden']) {
        const rejected = await isolatedJson('/api/evaluation-jobs', { method: 'POST', headers, body: JSON.stringify({ suite }) })
        expect(rejected.response.status).toBe(400)
      }
      const started = await isolatedJson('/api/evaluation-jobs', { method: 'POST', headers, body: JSON.stringify({ suite: 'retrieval-all' }) })
      expect(started.response.status).toBe(202)
      const duplicate = await isolatedJson('/api/evaluation-jobs', { method: 'POST', headers, body: JSON.stringify({ suite: 'retrieval-all' }) })
      expect(duplicate.response.status).toBe(409)
      await vi.waitUntil(() => typeof release === 'function')
      release()
      await expect.poll(async () => (await isolatedJson(`/api/evaluation-jobs/${started.body.run_id}`)).body.status).toBe('completed')
      const job = (await isolatedJson(`/api/evaluation-jobs/${started.body.run_id}`)).body
      expect(job).toMatchObject({ suite: 'retrieval-all', percent: 100, case_count: 2, network_attempts: 0 })
      expect(job.output_path.startsWith(roots.evaluationRoot)).toBe(true)
      expect((await isolatedJson('/api/eval-runs')).body.runs).toEqual([expect.objectContaining({
        run_id: started.body.run_id, suite: 'retrieval-all', case_count: 2, current_retrieval: true,
      })])
    } finally {
      release?.()
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(isolatedRoot, { recursive: true, force: true })
    }
  })

  it('creates idempotent governed and draft replay jobs without accepting executable client input', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const governed = (await json('/api/evaluation-cases')).body.cases[0]
    const governedRequest = {
      request_id: randomUUID(), definition_origin: 'governed', case_id: governed.case_id,
    }
    const created = await json('/api/evaluation-replays', {
      method: 'POST', headers, body: JSON.stringify(governedRequest),
    })
    expect(created.response.status).toBe(202)
    expect(created.body).toMatchObject({
      disposition: 'created',
      job: {
        definition_origin: 'governed', case_id: governed.case_id,
        suite: governed.suite, definition_digest: governed.definition_digest,
      },
    })
    const existing = await json('/api/evaluation-replays', {
      method: 'POST', headers, body: JSON.stringify(governedRequest),
    })
    expect(existing.response.status).toBe(200)
    expect(existing.body).toMatchObject({ disposition: 'existing', job: { run_id: created.body.job.run_id } })

    const conflict = await json('/api/evaluation-replays', {
      method: 'POST', headers,
      body: JSON.stringify({ request_id: governedRequest.request_id, definition_origin: 'draft', draft_id: 'another-draft' }),
    })
    expect(conflict.response.status).toBe(409)
    expect(conflict.body.error).toMatchObject({ code: 'EVALUATION_REQUEST_ID_REUSED', retryable: false })

    for (const extra of [
      { suite: governed.suite },
      { definition: governed.definition },
    ]) {
      const rejected = await json('/api/evaluation-replays', {
        method: 'POST', headers,
        body: JSON.stringify({ ...governedRequest, request_id: randomUUID(), ...extra }),
      })
      expect(rejected.response.status).toBe(400)
      expect(rejected.body.error).toMatchObject({ code: 'INVALID_EVALUATION_INPUT' })
    }

    await expect.poll(async () => (await json(`/api/evaluation-replays/${created.body.job.run_id}`)).body.status).toBe('completed')
    const completed = (await json(`/api/evaluation-replays/${created.body.job.run_id}`)).body
    const manifest = JSON.parse(readFileSync(join(completed.output_path, 'input', 'manifest.json'), 'utf8'))
    expect(manifest).toMatchObject({
      request_id: governedRequest.request_id,
      definition_origin: 'governed', suite: governed.suite,
      definition_digest: governed.definition_digest,
      runner_version: expect.any(String),
    })
    expect(JSON.parse(readFileSync(join(completed.output_path, 'input', 'definition.json'), 'utf8'))).toEqual(governed.definition)
    expect((await json('/api/journey')).body.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        event_id: `journey:evaluation-replay:${completed.run_id}`,
        type: 'evaluation.replay.completed', run_id: completed.run_id,
      }),
    ]))

    const draftSave = await json('/api/evaluation-drafts', {
      method: 'POST', headers,
      body: JSON.stringify({
        kind: 'new', target_suite: governed.suite, actor: 'replay-author',
        definition: { ...governed.definition, case_id: `replay-new-${randomUUID()}` },
      }),
    })
    expect(draftSave.response.status).toBe(201)
    const draftReplay = await json('/api/evaluation-replays', {
      method: 'POST', headers,
      body: JSON.stringify({ request_id: randomUUID(), definition_origin: 'draft', draft_id: draftSave.body.draft_id }),
    })
    expect(draftReplay.response.status).toBe(202)
    expect(draftReplay.body.job).toMatchObject({
      definition_origin: 'draft', draft_id: draftSave.body.draft_id,
      definition_digest: draftSave.body.definition_digest,
    })
    await expect.poll(async () => (await json(`/api/evaluation-replays/${draftReplay.body.job.run_id}`)).body.status).toBe('completed')
  })

  it('does not expose a completed replay until its journey activity is durable', async () => {
    const isolatedRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-replay-activity-order-'))
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: join(isolatedRoot, 'state'), syncRoot: join(isolatedRoot, 'state', 'sync'),
      evaluationRoot: join(isolatedRoot, 'evaluation'),
    })
    let releaseActivity
    let activityStarted
    const activityStartedPromise = new Promise(resolve => { activityStarted = resolve })
    const isolated = await startServer({
      testRoots: roots, port: 0, syncMode: 'fixture',
      evaluationReplayOptions: {
        persistActivity: async event => {
          activityStarted(event)
          await new Promise(resolve => { releaseActivity = resolve })
        },
      },
    })
    const isolatedUrl = `http://127.0.0.1:${isolated.address().port}`
    try {
      const cases = await fetch(`${isolatedUrl}/api/evaluation-cases`).then(response => response.json())
      const started = await fetch(`${isolatedUrl}/api/evaluation-replays`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: isolatedUrl },
        body: JSON.stringify({ request_id: randomUUID(), definition_origin: 'governed', case_id: cases.cases[0].case_id }),
      }).then(async response => ({ response, body: await response.json() }))
      expect(started.response.status).toBe(202)
      const event = await activityStartedPromise
      expect(event).toMatchObject({ type: 'evaluation.replay.completed', run_id: started.body.job.run_id })
      const duringAppend = await fetch(`${isolatedUrl}/api/evaluation-replays/${started.body.job.run_id}`).then(response => response.json())
      expect(duringAppend.status).not.toBe('completed')
      releaseActivity()
      await expect.poll(async () => fetch(`${isolatedUrl}/api/evaluation-replays/${started.body.job.run_id}`).then(response => response.json()).then(job => job.status)).toBe('completed')
    } finally {
      releaseActivity?.()
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(isolatedRoot, { recursive: true, force: true })
    }
  })

  it('waits for a running replay through the public server idle barrier', async () => {
    const isolatedRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-server-idle-'))
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: join(isolatedRoot, 'state'), syncRoot: join(isolatedRoot, 'state', 'sync'),
      evaluationRoot: join(isolatedRoot, 'evaluation'),
    })
    let finishReplay
    let markReplayStarted
    const replayStarted = new Promise(resolveReplay => { markReplayStarted = resolveReplay })
    const isolated = await startServer({
      testRoots: roots, port: 0, syncMode: 'fixture',
      evaluationReplayOptions: {
        runCase: (_corpusRoot, suite, definition) => new Promise(resolveReplay => {
          markReplayStarted()
          finishReplay = () => resolveReplay({
            schema_version: 1, suite, offline: true, definition_digest: definitionDigest(definition),
            suites: [{ suite, summary: { failed: 0 }, cases: [{ case_id: definition.case_id, passed: true }] }],
            mutations: [], network_attempts: [], passed: true,
          })
        }),
      },
    })
    const isolatedUrl = `http://127.0.0.1:${isolated.address().port}`
    try {
      const cases = await fetch(`${isolatedUrl}/api/evaluation-cases`).then(response => response.json())
      const started = await fetch(`${isolatedUrl}/api/evaluation-replays`, {
        method: 'POST', headers: { 'content-type': 'application/json', origin: isolatedUrl },
        body: JSON.stringify({ request_id: randomUUID(), definition_origin: 'governed', case_id: cases.cases[0].case_id }),
      }).then(async response => ({ response, body: await response.json() }))
      expect(started.response.status).toBe(202)
      await replayStarted

      let idle = false
      const waiting = isolated.waitForIdle().then(() => { idle = true })
      await Promise.resolve()
      expect(idle).toBe(false)

      finishReplay()
      await waiting
      const completed = await fetch(`${isolatedUrl}/api/evaluation-replays/${started.body.job.run_id}`).then(response => response.json())
      expect(completed.status).toBe('completed')
    } finally {
      finishReplay?.()
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(isolatedRoot, { recursive: true, force: true })
    }
  })

  it('returns stable busy diagnostics for a different replay operation', async () => {
    const isolatedRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-replay-busy-'))
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: join(isolatedRoot, 'state'), syncRoot: join(isolatedRoot, 'state', 'sync'),
      evaluationRoot: join(isolatedRoot, 'evaluation'),
    })
    let finish
    const isolated = await startServer({
      testRoots: roots, port: 0, syncMode: 'fixture',
      evaluationReplayOptions: {
        runCase: (_corpusRoot, suite, definition) => new Promise(resolveRun => {
          finish = () => resolveRun({
            schema_version: 1, suite, offline: true,
            definition_digest: definitionDigest(definition),
            suites: [{ suite, summary: { failed: 0 }, cases: [{ case_id: definition.case_id, passed: true }] }],
            mutations: [], network_attempts: [], passed: true,
          })
        }),
      },
    })
    const isolatedUrl = `http://127.0.0.1:${isolated.address().port}`
    const request = async body => {
      const response = await fetch(`${isolatedUrl}/api/evaluation-replays`, {
        method: 'POST', headers: { 'content-type': 'application/json', origin: isolatedUrl }, body: JSON.stringify(body),
      })
      return { response, body: await response.json() }
    }
    try {
      const cases = await fetch(`${isolatedUrl}/api/evaluation-cases`).then(response => response.json())
      const first = await request({ request_id: randomUUID(), definition_origin: 'governed', case_id: cases.cases[0].case_id })
      expect(first.response.status).toBe(202)
      const busy = await request({ request_id: randomUUID(), definition_origin: 'governed', case_id: cases.cases[1].case_id })
      expect(busy.response.status).toBe(409)
      expect(busy.body).toEqual({ error: {
        code: 'EVALUATION_OPERATION_BUSY', message: 'Another evaluation or sync operation is active',
        retryable: true,
        details: { operation_id: first.body.job.run_id, operation_type: 'evaluation-replay' },
      } })
      await vi.waitUntil(() => typeof finish === 'function')
      finish()
      await expect.poll(async () => fetch(`${isolatedUrl}/api/evaluation-replays/${first.body.job.run_id}`).then(response => response.json()).then(job => job.status)).toBe('completed')
    } finally {
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(isolatedRoot, { recursive: true, force: true })
    }
  })

  it('retries only failed replay jobs with a fresh request and persisted retry_of input', async () => {
    const isolatedRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-replay-retry-'))
    const roots = Object.freeze({
      ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
      stateRoot: join(isolatedRoot, 'state'), syncRoot: join(isolatedRoot, 'state', 'sync'),
      evaluationRoot: join(isolatedRoot, 'evaluation'),
    })
    const ids = ['eval-phase0-http-failed', 'eval-phase0-http-retry']
    const isolated = await startServer({
      testRoots: roots, port: 0, syncMode: 'fixture',
      evaluationReplayOptions: {
        identity: () => ids.shift(),
        runCase: async () => { throw new Error('injected replay failure') },
      },
    })
    const isolatedUrl = `http://127.0.0.1:${isolated.address().port}`
    const post = async (path, body) => {
      const response = await fetch(`${isolatedUrl}${path}`, {
        method: 'POST', headers: { 'content-type': 'application/json', origin: isolatedUrl }, body: JSON.stringify(body),
      })
      return { response, body: await response.json() }
    }
    try {
      const cases = await fetch(`${isolatedUrl}/api/evaluation-cases`).then(response => response.json())
      const started = await post('/api/evaluation-replays', {
        request_id: randomUUID(), definition_origin: 'governed', case_id: cases.cases[0].case_id,
      })
      await expect.poll(async () => fetch(`${isolatedUrl}/api/evaluation-replays/${started.body.job.run_id}`).then(response => response.json()).then(job => job.status)).toBe('failed')
      const retried = await post(`/api/evaluation-replays/${started.body.job.run_id}/retry`, { request_id: randomUUID() })
      expect(retried.response.status).toBe(202)
      expect(retried.body).toMatchObject({
        disposition: 'created', job: { run_id: 'eval-phase0-http-retry', retry_of: started.body.job.run_id },
      })
      const manifest = JSON.parse(readFileSync(join(roots.evaluationRoot, 'eval-phase0-http-retry', 'input', 'manifest.json'), 'utf8'))
      expect(manifest.retry_of).toBe(started.body.job.run_id)
      const invalid = await post(`/api/evaluation-replays/${retried.body.job.run_id}/retry`, { request_id: randomUUID() })
      expect(invalid.response.status).toBe(422)
      expect(invalid.body.error).toMatchObject({ code: 'REPLAY_NOT_RETRYABLE' })
      await expect.poll(async () => fetch(`${isolatedUrl}/api/evaluation-replays/${retried.body.job.run_id}`).then(response => response.json()).then(job => job.status)).toBe('failed')
    } finally {
      await new Promise(resolveClose => isolated.close(resolveClose))
      rmSync(isolatedRoot, { recursive: true, force: true })
    }
  })

  it('creates and terminally reviews a replayed promotion without changing governed cases', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const casesBefore = (await json('/api/evaluation-cases')).body.cases
    const template = casesBefore.find(item => item.suite === 'phase0')
    const caseId = `P0-promotion-${randomUUID()}`
    const draftSave = await json('/api/evaluation-drafts', {
      method: 'POST', headers,
      body: JSON.stringify({
        kind: 'new', target_suite: 'phase0', actor: 'promotion-author',
        definition: { ...template.definition, case_id: caseId, query: 'promotion route query' },
      }),
    })
    const replayed = await json('/api/evaluation-replays', {
      method: 'POST', headers,
      body: JSON.stringify({
        request_id: randomUUID(), definition_origin: 'draft', draft_id: draftSave.body.draft_id,
      }),
    })
    await expect.poll(async () => (
      await json(`/api/evaluation-replays/${replayed.body.job.run_id}`)
    ).body.status).toBe('completed')
    const createBody = { request_id: randomUUID(), actor: 'promotion-author' }

    const created = await json(`/api/evaluation-drafts/${draftSave.body.draft_id}/promotions`, {
      method: 'POST', headers, body: JSON.stringify(createBody),
    })
    expect(created.response.status).toBe(201)
    expect(created.body).toMatchObject({
      disposition: 'created',
      promotion: {
        draft_id: draftSave.body.draft_id, case_id: caseId,
        definition_digest: draftSave.body.definition_digest,
        status: 'proposed', application_state: 'not-enabled',
      },
    })
    const existing = await json(`/api/evaluation-drafts/${draftSave.body.draft_id}/promotions`, {
      method: 'POST', headers, body: JSON.stringify(createBody),
    })
    expect(existing.response.status).toBe(200)
    expect(existing.body.promotion.promotion_id).toBe(created.body.promotion.promotion_id)

    const missingReason = await json(`/api/evaluation-promotions/${created.body.promotion.promotion_id}/decisions`, {
      method: 'POST', headers,
      body: JSON.stringify({
        request_id: randomUUID(), decision: 'rejected', reviewer: 'promotion-reviewer',
        expected_promotion_digest: created.body.promotion.promotion_digest,
      }),
    })
    expect(missingReason.response.status).toBe(400)
    expect(missingReason.body.error).toMatchObject({ code: 'INVALID_EVALUATION_INPUT', details: { field: 'reason' } })

    const decisionBody = {
      request_id: randomUUID(), decision: 'approved', reviewer: 'promotion-reviewer',
      expected_promotion_digest: created.body.promotion.promotion_digest,
    }
    const approved = await json(`/api/evaluation-promotions/${created.body.promotion.promotion_id}/decisions`, {
      method: 'POST', headers, body: JSON.stringify(decisionBody),
    })
    expect(approved.response.status).toBe(201)
    expect(approved.body).toMatchObject({
      disposition: 'created',
      promotion: {
        status: 'approved', application_state: 'pending-apply', application_label: 'Awaiting apply',
        apply_attempt: null,
        apply_command: `node skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/scripts/apply-evaluation-promotion.mjs --state-root '${stateRoot}' --promotion '${created.body.promotion.promotion_id}' --repo-root '/absolute/non-protected-feature-worktree'`,
      },
    })
    const promotionList = await json('/api/evaluation-promotions')
    expect(promotionList.response.status).toBe(200)
    expect(promotionList.body.promotions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        promotion_id: created.body.promotion.promotion_id,
        status: 'approved', application_state: 'pending-apply',
      }),
    ]))
    const promotionDetail = await json(`/api/evaluation-promotions/${created.body.promotion.promotion_id}`)
    expect(promotionDetail.response.status).toBe(200)
    expect(promotionDetail.body).toMatchObject({
      promotion_id: created.body.promotion.promotion_id,
      status: 'approved', application_state: 'pending-apply',
    })
    const { attempt, prepared } = await appendCompleteApplyAttempt(approved.body.promotion)
    const appliedDetail = await json(`/api/evaluation-promotions/${created.body.promotion.promotion_id}`)
    expect(appliedDetail.response.status).toBe(200)
    expect(appliedDetail.body).toMatchObject({
      application_state: 'applied-to-worktree', application_label: 'Applied to worktree',
      apply_attempt: {
        attempt_id: attempt.identity.attempt_id, status: 'complete', phase: 'complete',
        target_file: prepared.target_file, resulting_digest: prepared.resulting_digest,
      },
    })
    const repeated = await json(`/api/evaluation-promotions/${created.body.promotion.promotion_id}/decisions`, {
      method: 'POST', headers, body: JSON.stringify(decisionBody),
    })
    expect(repeated.response.status).toBe(200)
    expect(repeated.body.promotion.status).toBe('approved')
    expect((await json('/api/evaluation-cases')).body.cases).toEqual(casesBefore)
    expect((await json('/api/journey')).body.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        event_id: `journey:evaluation-promotion:${created.body.promotion.promotion_id}:proposed`,
        type: 'evaluation.promotion.proposed', application_state: 'not-enabled',
      }),
      expect.objectContaining({
        event_id: `journey:evaluation-promotion:${created.body.promotion.promotion_id}:decision`,
        type: 'evaluation.promotion.decided', application_state: 'pending-apply', review_status: 'approved',
      }),
    ]))
  })

  it('returns stable promotion errors for untested drafts and unknown promotion IDs', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const template = (await json('/api/evaluation-cases')).body.cases.find(item => item.suite === 'phase45')
    const saved = await json('/api/evaluation-drafts', {
      method: 'POST', headers,
      body: JSON.stringify({
        kind: 'new', target_suite: 'phase45', actor: 'promotion-author',
        definition: { ...template.definition, case_id: `XF-promotion-${randomUUID()}` },
      }),
    })
    const untested = await json(`/api/evaluation-drafts/${saved.body.draft_id}/promotions`, {
      method: 'POST', headers,
      body: JSON.stringify({ request_id: randomUUID(), actor: 'promotion-author' }),
    })
    expect(untested.response.status).toBe(409)
    expect(untested.body.error).toMatchObject({
      code: 'DRAFT_REPLAY_REQUIRED', retryable: false,
      details: { draft_id: saved.body.draft_id, suite: 'phase45' },
    })

    const unknown = await json('/api/evaluation-promotions/not-a-promotion/decisions', {
      method: 'POST', headers,
      body: JSON.stringify({
        request_id: randomUUID(), decision: 'approved', reviewer: 'promotion-reviewer',
        expected_promotion_digest: `sha256:${'a'.repeat(64)}`,
      }),
    })
    expect(unknown.response.status).toBe(404)
    expect(unknown.body.error).toEqual({
      code: 'EVALUATION_CASE_NOT_FOUND', message: 'Unknown evaluation promotion "not-a-promotion"',
      retryable: false, details: { promotion_id: 'not-a-promotion' },
    })
  })

  it('serves retrieval-only suites and complete canonical list/detail case definitions', async () => {
    const catalog = await json('/api/evaluation-suites')
    expect(catalog.response.status).toBe(200)
    expect(catalog.body.suites.map(item => item.id)).toEqual(['retrieval-all', 'phase0', 'phase45'])

    const cases = await json('/api/evaluation-cases')
    expect(cases.response.status).toBe(200)
    expect(cases.body.cases.some(item => item.case_id.startsWith('GOLDEN-'))).toBe(false)
    expect(cases.body.cases.find(item => item.case_id === 'P0-document-object')).toMatchObject({
      suite: 'phase0',
      definition: {
        query: 'microstrategy document prompt layout', mutation_guard: 'facets',
        required_facets: { product_objects: ['document'] },
        assert_selected_facets: { product_objects: ['document'] },
        fixtures: expect.arrayContaining([expect.objectContaining({ artifact_id: 'knowledge:document', facets: { product_objects: ['document'] } })]),
      },
      definition_digest: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
      display: {
        expected_result: 'Retrieve document-specific knowledge.', dataset: 'knowledge/inventory/artifacts.json',
        cutoff: 5, json_reference: expect.objectContaining({ label: 'evaluation/phase0-retrieval.json' }),
      },
    })

    const dossier = await json('/api/evaluation-cases/XF-invalid-projection')
    expect(dossier.response.status).toBe(200)
    expect(dossier.body).toMatchObject({
      suite: 'phase45',
      definition: {
        mutation_guard: 'projection', expected_projection_errors: 1,
        fixtures: expect.arrayContaining([expect.objectContaining({ artifact_id: 'xf:projection-invalid', projection_valid: false })]),
      },
      dossier: { required_positive_references: expect.any(Array), hard_negative_references: expect.any(Array), latest_result: null },
    })
    expect(JSON.stringify(dossier.body)).not.toContain('GOLDEN-')

    const unknown = await json('/api/evaluation-cases/not-a-case')
    expect(unknown.response.status).toBe(404)
    expect(unknown.body).toEqual({ error: {
      code: 'EVALUATION_CASE_NOT_FOUND', message: 'Unknown evaluation case "not-a-case"',
      retryable: false, details: { case_id: 'not-a-case' },
    } })
  })

  it('returns a deterministic conflict when governed retrieval suites reuse a case ID', async () => {
    const fixture = await startEvaluationCaseFixture()
    try {
      const colliding = {
        ...fixture.phase45,
        cases: [{ ...fixture.phase45.cases[0], case_id: fixture.phase0.cases[0].case_id }, ...fixture.phase45.cases.slice(1)],
      }
      writeFileSync(join(fixture.caseRoot, 'phase45.json'), JSON.stringify(colliding))
      const response = await fetch(`${fixture.baseUrl}/api/evaluation-cases`)
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({
        error: {
          code: 'EVALUATION_CASE_ID_COLLISION',
          message: `Evaluation case ID "${fixture.phase0.cases[0].case_id}" exists in both phase0 and phase45`,
          retryable: false,
          details: { case_id: fixture.phase0.cases[0].case_id, suites: ['phase0', 'phase45'] },
        },
      })
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('returns a stable server error for malformed governed evaluation JSON', async () => {
    const fixture = await startEvaluationCaseFixture()
    try {
      writeFileSync(join(fixture.caseRoot, 'phase0.json'), '{"schema_version":1,')
      const response = await fetch(`${fixture.baseUrl}/api/evaluation-cases`)
      expect(response.status).toBe(500)
      expect(await response.json()).toEqual({ error: {
        code: 'EVALUATION_SUITE_JSON_INVALID',
        message: 'Governed phase0 evaluation suite phase0.json contains invalid JSON',
        retryable: false,
        details: { suite: 'phase0', file: 'phase0.json' },
      } })
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('returns a stable server error for an invalid canonical governed case', async () => {
    const fixture = await startEvaluationCaseFixture()
    try {
      const invalid = {
        ...fixture.phase45,
        cases: [{ ...fixture.phase45.cases[0], expected_projection_errors: 'one' }, ...fixture.phase45.cases.slice(1)],
      }
      writeFileSync(join(fixture.caseRoot, 'phase45.json'), JSON.stringify(invalid))
      const response = await fetch(`${fixture.baseUrl}/api/evaluation-cases/${encodeURIComponent(fixture.phase45.cases[0].case_id)}`)
      expect(response.status).toBe(500)
      expect(await response.json()).toEqual({ error: {
        code: 'EVALUATION_CASE_DEFINITION_INVALID',
        message: `Governed phase45 evaluation case "${fixture.phase45.cases[0].case_id}" is invalid`,
        retryable: false,
        details: {
          suite: 'phase45', file: 'phase45.json', index: 0,
          case_id: fixture.phase45.cases[0].case_id,
          reason: 'expected_projection_errors must be a non-negative integer',
        },
      } })
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('lists, gets, and saves exact schema-v2 evaluation draft revisions with nested errors', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const governed = (await json('/api/evaluation-cases')).body.cases[0]
    const body = {
      kind: 'edit', base_case_id: governed.case_id, expected_base_digest: governed.definition_digest,
      definition: { ...governed.definition, query: `${governed.definition.query} edited` }, actor: 'qa-operator',
    }
    const saved = await json('/api/evaluation-drafts', { method: 'POST', headers, body: JSON.stringify(body) })
    expect(saved.response.status).toBe(201)
    expect(saved.body).toMatchObject({ schema_version: 2, application_state: 'not-enabled', enabled: false, definition: body.definition })
    expect((await json(`/api/evaluation-drafts/${saved.body.draft_id}`)).body).toMatchObject({ draft_id: saved.body.draft_id, is_latest: true })
    expect((await json('/api/evaluation-drafts')).body.drafts).toEqual(expect.arrayContaining([
      expect.objectContaining({ draft_id: saved.body.draft_id }),
    ]))
    expect((await json('/api/journey')).body.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        event_id: `journey:evaluation-draft:${saved.body.draft_id}`,
        type: 'evaluation.draft.saved', artifact_id: saved.body.draft_id,
        artifact_digest: saved.body.definition_digest, application_state: 'not-enabled',
      }),
    ]))

    const invalid = await json('/api/evaluation-drafts', { method: 'POST', headers, body: JSON.stringify({ ...body, enabled: true }) })
    expect(invalid.response.status).toBe(400)
    expect(invalid.body).toEqual({ error: {
      code: 'INVALID_EVALUATION_INPUT', message: 'Unknown evaluation draft field: enabled',
      retryable: false, details: { field: 'enabled' },
    } })
    const missing = await json('/api/evaluation-drafts/not-a-draft')
    expect(missing.response.status).toBe(404)
    expect(missing.body.error).toMatchObject({ code: 'EVALUATION_CASE_NOT_FOUND', retryable: false, details: { draft_id: 'not-a-draft' } })
    expect((await fetch(`${baseUrl}/api/evaluation-case-drafts`, { method: 'POST', headers, body: JSON.stringify(body) })).status).toBe(404)
  })

  it('uses a 1 MiB evaluation-draft body limit while other mutations stay at 64 KiB', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const governed = (await json('/api/evaluation-cases')).body.cases[0]
    const underLimit = {
      kind: 'new', target_suite: governed.suite, actor: 'qa-operator',
      definition: { ...governed.definition, case_id: 'P0-large-draft', query: 'q'.repeat(70_000) },
    }
    const accepted = await json('/api/evaluation-drafts', { method: 'POST', headers, body: JSON.stringify(underLimit) })
    expect(accepted.response.status).toBe(201)

    const malformed = await json('/api/evaluation-drafts', { method: 'POST', headers, body: '{"kind":' })
    expect(malformed.response.status).toBe(400)
    expect(malformed.body).toEqual({ error: {
      code: 'INVALID_EVALUATION_INPUT', message: 'Evaluation draft body must be valid JSON',
      retryable: false, details: {},
    } })

    const ordinary = await json('/api/retrieval-lab', {
      method: 'POST', headers, body: JSON.stringify({ query: 'q'.repeat(70_000), limit: 5 }),
    })
    expect(ordinary.response.status).toBe(413)
    expect(ordinary.body).toEqual({ error: {
      code: 'REQUEST_BODY_TOO_LARGE', message: 'Request body exceeds 65536 bytes',
      retryable: false, details: { limit_bytes: 65_536 },
    } })

    const before = (await json('/api/evaluation-drafts')).body.drafts.length
    const oversized = await json('/api/evaluation-drafts', {
      method: 'POST', headers, body: JSON.stringify({ ...underLimit, actor: 'x'.repeat(1_048_576) }),
    })
    expect(oversized.response.status).toBe(413)
    expect(oversized.body).toEqual({ error: {
      code: 'REQUEST_BODY_TOO_LARGE', message: 'Request body exceeds 1048576 bytes',
      retryable: false, details: { limit_bytes: 1_048_576 },
    } })
    expect((await json('/api/evaluation-drafts')).body.drafts).toHaveLength(before)
  })

  it('returns nested evaluation errors for draft mutation preflight while unrelated routes stay unchanged', async () => {
    const missingType = await json('/api/evaluation-drafts', {
      method: 'POST', headers: { origin: baseUrl }, body: '{}',
    })
    expect(missingType.response.status).toBe(400)
    expect(missingType.body).toEqual({ error: {
      code: 'INVALID_EVALUATION_INPUT', message: 'Mutation requests require application/json',
      retryable: false, details: {},
    } })

    const wrongOrigin = await json('/api/evaluation-drafts', {
      method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://example.test' }, body: '{}',
    })
    expect(wrongOrigin.response.status).toBe(400)
    expect(wrongOrigin.body).toEqual({ error: {
      code: 'INVALID_EVALUATION_INPUT', message: 'Mutation origin is not allowed',
      retryable: false, details: {},
    } })

    const unrelated = await json('/api/retrieval-lab', {
      method: 'POST', headers: { origin: baseUrl }, body: '{}',
    })
    expect(unrelated.response.status).toBe(400)
    expect(unrelated.body).toEqual({ error: 'Mutation requests require application/json' })
  })

  it('accepts digest-bound feedback without accepting governance actions', async () => {
    const artifact = (await json('/api/artifacts')).body.artifacts.find(item => item.kind === 'live-article')
    const preview = (await json(`/api/artifacts/${encodeURIComponent(artifact.artifact_id)}/preview`)).body
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const payload = {
      request_id: randomUUID(), artifact_id: artifact.artifact_id,
      artifact_digest: preview.digest, reviewer: 'browser-reviewer', note: 'Useful knowledge.',
    }
    for (const action of ['approve', 'request-changes', 'reject']) {
      const invalid = await json('/api/feedback', { method: 'POST', headers, body: JSON.stringify({ ...payload, request_id: randomUUID(), action }) })
      expect(invalid.response.status).toBe(400)
    }
    const saved = await json('/api/feedback', { method: 'POST', headers, body: JSON.stringify(payload) })
    expect(saved.response.status).toBe(201)
    expect(saved.body.event).toMatchObject({ action: 'feedback', status: 'pending', note: 'Useful knowledge.' })
    const retried = await json('/api/feedback', { method: 'POST', headers, body: JSON.stringify(payload) })
    expect(retried.response.status).toBe(201)
    expect(retried.body.event.event_id).toBe(saved.body.event.event_id)
    expect(retried.body.activity_event.event_id).toBe(saved.body.activity_event.event_id)
    const conflict = await json('/api/feedback', { method: 'POST', headers, body: JSON.stringify({ ...payload, note: 'Different note.' }) })
    expect(conflict.response.status).toBe(409)
    expect(conflict.body.error).toMatch(/conflict/i)
    expect((await fetch(`${baseUrl}/api/publish`, { method: 'POST', headers })).status).toBe(404)
  })

  it('binds artifact feedback to projected review status and returns typed stale conflicts', async () => {
    const fixture = await startGovernanceFixture()
    const fixtureJson = async (path, options) => {
      const response = await fetch(`${fixture.baseUrl}${path}`, options)
      return { response, body: await response.json() }
    }
    const headers = { 'content-type': 'application/json', origin: fixture.baseUrl }
    try {
      const preview = (await fixtureJson('/api/artifacts/review%3Aone/preview')).body
      const approved = await fixtureJson('/api/artifacts/review%3Aone/reviews', {
        method: 'POST', headers, body: JSON.stringify({
          action: 'approve', actor: 'qa-owner', comment: 'Evidence is ready for processing.',
          expected_digest: preview.digest, expected_status: 'needs-review', request_id: 'feedback-status-approve',
        }),
      })
      expect(approved.response.status).toBe(201)

      const feedback = await fixtureJson('/api/feedback', {
        method: 'POST', headers, body: JSON.stringify({
          request_id: randomUUID(), artifact_id: 'review:one', artifact_digest: preview.digest,
          reviewer: 'qa-owner', note: 'Preserve this processing context.',
        }),
      })
      expect(feedback.response.status).toBe(201)
      expect(feedback.body).toMatchObject({
        event: { submission_status: 'needs-process' },
        activity_event: { submission_status: 'needs-process' },
      })
      expect((await fixtureJson('/api/feedback')).body.events).toContainEqual(
        expect.objectContaining({ event_id: feedback.body.event.event_id, submission_status: 'needs-process' }),
      )
      expect((await fixtureJson('/api/journey')).body.events).toContainEqual(
        expect.objectContaining({ event_id: feedback.body.activity_event.event_id, submission_status: 'needs-process' }),
      )

      await createJourneyJournal(join(fixture.root, 'state', 'journal')).append({
        event_id: 'processing:feedback-status:review-one', type: 'processing.completed', actor: 'processor',
        summary: 'Processed review:one', run_id: 'feedback-status', artifact_id: 'review:one',
        artifact_digest: preview.digest, output_evidence: [{ path: 'domain/review-one.md', digest: preview.digest }],
        evidence_refs: [`domain/review-one.md@${preview.digest}`],
      })
      const processedFeedback = await fixtureJson('/api/feedback', {
        method: 'POST', headers, body: JSON.stringify({
          request_id: randomUUID(), artifact_id: 'review:one', artifact_digest: preview.digest,
          reviewer: 'qa-owner', note: 'Preserve the completed processing context.',
        }),
      })
      expect(processedFeedback.response.status).toBe(201)
      expect(processedFeedback.body).toMatchObject({
        event: { submission_status: 'processed' },
        activity_event: { submission_status: 'processed' },
      })
      expect((await fixtureJson('/api/feedback')).body.events).toContainEqual(
        expect.objectContaining({ event_id: processedFeedback.body.event.event_id, submission_status: 'processed' }),
      )
      expect((await fixtureJson('/api/journey')).body.events).toContainEqual(
        expect.objectContaining({ event_id: processedFeedback.body.activity_event.event_id, submission_status: 'processed' }),
      )

      const stale = await fixtureJson('/api/feedback', {
        method: 'POST', headers, body: JSON.stringify({
          request_id: randomUUID(), artifact_id: 'review:one', artifact_digest: `sha256:${'0'.repeat(64)}`,
          reviewer: 'qa-owner', note: 'This digest is stale.',
        }),
      })
      expect(stale).toMatchObject({ response: { status: 409 }, body: { code: 'FEEDBACK_STALE' } })
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('reconciles a durable feedback claim after the artifact changes before Activity retry', async () => {
    let failOnce = true
    const fixture = await startFeedbackFixture({
      feedbackRequestOptions: {
        afterFeedbackPersisted: async () => {
          if (!failOnce) return
          failOnce = false
          throw new Error('injected after feedback persistence')
        },
      },
    })
    const fixtureJson = async (path, options) => {
      const response = await fetch(`${fixture.baseUrl}${path}`, options)
      return { response, body: await response.json() }
    }
    const headers = { 'content-type': 'application/json', origin: fixture.baseUrl }
    try {
      const before = (await fixtureJson('/api/artifacts/draft/preview')).body
      const payload = {
        request_id: randomUUID(), artifact_id: 'draft', artifact_digest: before.digest,
        reviewer: 'inventory-reviewer', note: 'Complete this exact durable request.',
      }
      const first = await fixtureJson('/api/feedback', { method: 'POST', headers, body: JSON.stringify(payload) })
      expect(first.response.status).toBe(400)
      expect(first.body.error).toContain('injected after feedback persistence')

      const artifactPath = join(fixture.knowledgeRoot, 'domain', 'draft.md')
      writeFileSync(artifactPath, 'artifact changed after feedback persistence\n')
      const changedBytes = readFileSync(artifactPath)
      const retry = await fixtureJson('/api/feedback', { method: 'POST', headers, body: JSON.stringify(payload) })
      expect(retry.response.status).toBe(201)
      expect(retry.body).toMatchObject({
        event: { event_id: `feedback:${payload.request_id}` },
        activity_event: { event_id: `journey:feedback:${payload.request_id}` },
        deduplicated: true,
      })
      expect(readFileSync(artifactPath)).toEqual(changedBytes)

      const feedback = (await fixtureJson('/api/feedback')).body.events
        .filter(event => event.artifact_id === payload.artifact_id)
      const activity = (await fixtureJson('/api/journey')).body.events
        .filter(event => event.type === 'artifact.feedback' && event.artifact_id === payload.artifact_id)
      expect(feedback).toHaveLength(1)
      expect(activity).toHaveLength(1)

      const conflict = await fixtureJson('/api/feedback', {
        method: 'POST', headers, body: JSON.stringify({ ...payload, note: 'Different request body.' }),
      })
      expect(conflict.response.status).toBe(409)
      expect(readFileSync(artifactPath)).toEqual(changedBytes)
      expect((await fixtureJson('/api/feedback')).body.events.filter(event => event.artifact_id === payload.artifact_id)).toHaveLength(1)
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('persists feedback for every inventory status without changing knowledge or governance', async () => {
    const fixture = await startFeedbackFixture()
    const fixtureJson = async (path, options) => {
      const response = await fetch(`${fixture.baseUrl}${path}`, options)
      return { response, body: await response.json() }
    }
    const headers = { 'content-type': 'application/json', origin: fixture.baseUrl }
    const retrieve = () => fixtureJson('/api/retrieval-lab', {
      method: 'POST', headers, body: JSON.stringify({ query: 'feedback fixture', limit: 20 }),
    })
    try {
      const inventory = (await fixtureJson('/api/artifacts')).body.artifacts
      const cases = [
        ['processed', 'published'], ['needs-review', 'needs-review'], ['draft', 'draft'],
        ['rejected', 'rejected'], ['system-inventory', 'current'],
        ['unknown-status', 'unexpected-status'], ['missing-status', 'draft'],
      ]
      const retrievalBefore = (await retrieve()).body
      for (const [artifactId, status] of cases) {
        const encoded = encodeURIComponent(artifactId)
        const before = (await fixtureJson(`/api/artifacts/${encoded}/preview`)).body
        const reviewBefore = (await fixtureJson(`/api/artifacts/${encoded}/reviews`)).body.review
        const artifact = inventory.find(item => item.artifact_id === artifactId)
        const originalBytes = readFileSync(join(fixture.knowledgeRoot, artifact.path))
        expect(before).toMatchObject({ status, feedback_allowed: true })
        const saved = await fixtureJson('/api/feedback', { method: 'POST', headers, body: JSON.stringify({
          request_id: randomUUID(), artifact_id: artifactId, artifact_digest: before.digest,
          reviewer: 'inventory-reviewer', note: `Feedback for ${artifactId}`,
        }) })
        expect(saved.response.status).toBe(201)
        const after = (await fixtureJson(`/api/artifacts/${encoded}/preview`)).body
        expect(after).toMatchObject({ status, digest: before.digest, content: before.content })
        expect(readFileSync(join(fixture.knowledgeRoot, artifact.path))).toEqual(originalBytes)
        expect((await fixtureJson(`/api/artifacts/${encoded}/reviews`)).body.review).toEqual(reviewBefore)
      }
      expect((await retrieve()).body).toEqual(retrievalBefore)
      const events = (await fixtureJson('/api/feedback')).body.events
      expect(events.filter(event => cases.some(([artifactId]) => artifactId === event.artifact_id))).toHaveLength(cases.length)
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('rejects governance actions on system and immutable artifacts while keeping retractions append-only', async () => {
    const headers = { 'content-type': 'application/json', origin: baseUrl }
    const inventory = (await json('/api/artifacts')).body.artifacts
    const proposal = inventory.find(item => item.kind === 'staging-proposal')
    const system = inventory.find(item => item.kind === 'system-file')
    const immutable = inventory.find(item => item.kind === 'live-article')
    const preview = (await json(`/api/artifacts/${encodeURIComponent(proposal.artifact_id)}/preview`)).body
    const original = readFileSync(join(repoRoot, 'knowledge', proposal.path))
    const postReview = (id, body) => json(`/api/artifacts/${encodeURIComponent(id)}/reviews`, { method: 'POST', headers, body: JSON.stringify(body) })

    const whitespace = await postReview(proposal.artifact_id, { action: 'request-changes', reviewer: 'qa-owner', reason: '  ', expected_digest: preview.digest })
    expect(whitespace.response.status).toBe(400)
    const unknown = await postReview(proposal.artifact_id, { action: 'request-changes', reviewer: 'qa-owner', reason: 'detail', expected_digest: preview.digest, path: '/tmp' })
    expect(unknown.response.status).toBe(400)
    const stale = await postReview(proposal.artifact_id, { action: 'approve', reviewer: 'qa-owner', reason: '', expected_digest: 'sha256:stale' })
    expect(stale.response.status).toBe(400)

    const requested = await postReview(proposal.artifact_id, { action: 'request-changes', reviewer: 'qa-owner', reason: 'Clarify the reusable invariant.', expected_digest: preview.digest })
    expect(requested.response.status).toBe(201)
    expect((await json(`/api/artifacts/${encodeURIComponent(proposal.artifact_id)}/reviews`)).body.review).toMatchObject({ status: 'changes-requested', active_change_request: expect.objectContaining({ event_id: requested.body.event.event_id }) })
    const missingRetractionComment = await postReview(proposal.artifact_id, { action: 'retract-change-request', reviewer: 'qa-owner', reason: '', expected_digest: preview.digest })
    expect(missingRetractionComment.response.status).toBe(400)
    const retracted = await postReview(proposal.artifact_id, { action: 'retract-change-request', reviewer: 'qa-owner', reason: 'Correction was supplied.', expected_digest: preview.digest })
    expect(retracted.response.status).toBe(201)
    const events = (await json('/api/journey')).body.events.filter(event => event.artifact_id === proposal.artifact_id)
    expect(events.map(event => event.type)).toEqual(['artifact.previewed', 'review.change-requested', 'review.change-request.retracted'])
    expect(events.at(-1).evidence_refs).toEqual([requested.body.event.event_id])

    for (const artifact of [system, immutable]) {
      const digest = (await json(`/api/artifacts/${encodeURIComponent(artifact.artifact_id)}/preview`)).body.digest
      expect((await postReview(artifact.artifact_id, { action: 'approve', reviewer: 'qa-owner', reason: '', expected_digest: digest })).response.status).toBe(400)
    }
    expect(readFileSync(join(repoRoot, 'knowledge', proposal.path))).toEqual(original)
  })

  it('maps typed stale and request conflicts from durable artifact reviews to HTTP 409', async () => {
    const fixture = await startGovernanceFixture()
    const fixtureJson = async (path, options) => {
      const response = await fetch(`${fixture.baseUrl}${path}`, options)
      return { response, body: await response.json() }
    }
    const headers = { 'content-type': 'application/json', origin: fixture.baseUrl }
    try {
      const preview = await fixtureJson('/api/artifacts/review%3Aone/preview')
      const base = {
        action: 'request-changes', actor: 'qa-owner', comment: 'Clarify source scope.',
        expected_digest: preview.body.digest, expected_status: preview.body.status, request_id: 'http-review-1',
      }
      expect((await fixtureJson('/api/artifacts/review%3Aone/reviews', { method: 'POST', headers, body: JSON.stringify(base) })).response.status).toBe(201)
      const conflict = await fixtureJson('/api/artifacts/review%3Aone/reviews', {
        method: 'POST', headers, body: JSON.stringify({ ...base, comment: 'Different request payload.' }),
      })
      expect(conflict).toMatchObject({ response: { status: 409 }, body: { code: 'REVIEW_REQUEST_CONFLICT' } })
      const stale = await fixtureJson('/api/artifacts/review%3Aone/reviews', {
        method: 'POST', headers,
        body: JSON.stringify({ ...base, action: 'approve', comment: 'Approve stale bytes.', expected_digest: 'sha256:stale', request_id: 'http-review-stale' }),
      })
      expect(stale).toMatchObject({ response: { status: 409 }, body: { code: 'REVIEW_STALE' } })
    } finally {
      await new Promise(resolveClose => fixture.server.close(resolveClose))
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })
})

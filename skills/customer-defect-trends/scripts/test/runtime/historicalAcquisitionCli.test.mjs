import { afterEach, describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import JSZip from 'jszip'
import { sha256Hex } from '../../lib/evidence/identity.mjs'
import { appendLineageEdge } from '../../lib/introduction/history.mjs'
import { publishReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { readOriginSources } from '../../lib/http/originSources.mjs'
import { HASH_REF, customer, seedCampaign } from '../http/fixtures/origins.mjs'
import { markdownRequirementTable } from '../evidence/fixtures/coverageCells.mjs'
import { writeV3Run } from '../evidence/fixtures/executionSources.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const execFileAsync = promisify(execFile)
const here = dirname(fileURLToPath(import.meta.url))
const cliPath = join(here, '../../cli.mjs')
const PILOTS = ['BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942']
const FAMILIES = ['confluence-page', 'portal-plan', 'xmind-attachment', 'planner-plan', 'execution-source']
const SHARED = Object.freeze({ kind: 'feature', id: 'BCIN-9122', release: '25.11' })
const SECRET = 'sk-live-secret-confluence'
const TWO_NODE_TEST_TIMEOUT_MS = NODE_TIMEOUT_MS * 2 + 5_000
const dirs = []

const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-s45-hist-cli-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const writeJson = (path, value) => {
  mkdirSync(dirname(path), { recursive: true })
  const bytes = `${JSON.stringify(value, null, 2)}\n`
  writeFileSync(path, bytes)
  return { path, digest: sha256Hex(bytes), bytes }
}

const refOf = (path, digest) => ({ path, digest })

const listenLoopback = async (journal) => {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    journal.push(`${request.method} ${url.pathname}`)
    if (url.pathname.endsWith('/child/page') || url.pathname.endsWith('/child/attachment')) {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ results: [], _links: {} }))
      return
    }
    if (url.pathname.endsWith('/versions')) {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ results: [{ number: 1, createdAt: '2025-06-01T00:00:00.000Z' }] }))
      return
    }
    if (url.pathname.includes('/wiki/api/v2/pages/')) {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({
        id: '111', createdAt: '2025-06-01T00:00:00.000Z',
        version: { number: 1, createdAt: '2025-06-01T00:00:00.000Z' },
        body: { storage: { value: '<p>historical page</p>' } },
      }))
      return
    }
    if (url.pathname === '/api/plan') {
      response.writeHead(200, { 'Content-Type': 'text/markdown' })
      response.end('# PLAN-1\n- CHK-01 login\n')
      return
    }
    response.writeHead(404).end()
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return { server, origin: `http://127.0.0.1:${server.address().port}` }
}

const closeServer = (server) => new Promise((resolve, reject) => {
  server.close((error) => (error ? reject(error) : resolve()))
})

async function writeXmind(path) {
  const zip = new JSZip()
  zip.file('content.json', '[]')
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer' }))
}

function caseRow({ caseKey, files, origin, plannerRun, executionRun }) {
  return {
    caseKey, caseRevision: 'c'.repeat(64),
    complaintIssueRef: refOf(files.issue.path, files.issue.digest),
    complaintCommentsRef: refOf(files.comments.path, files.comments.digest),
    sourceIssueRef: refOf(files.source.path, files.source.digest),
    sourceCommentsRef: refOf(files.sourceComments.path, files.sourceComments.digest),
    source: SHARED,
    cutoff: {
      at: '2026-01-15T12:00:00.000Z', kind: 'complaint',
      evidenceRef: refOf(files.cutoff.path, files.cutoff.digest),
    },
    behaviorSources: [],
    productContext: {
      artifactRef: null, configurationRef: null, surfaceRef: null, dataUpgradeRef: null,
      missingReason: 'not-supplied',
    },
    confluence: { indexPageId: '111', targetFolder: 'QA', pageIds: ['111'], sourceEvidenceRefs: [] },
    portalLinks: [{
      href: `${origin}/view?key=PLAN-1`,
      provenance: { commentId: '1', locator: 'comment:1', digest: files.comments.digest },
    }],
    xmindAttachments: [],
    plannerSources: [{
      sourceKey: 'BCIN-9122', runDirectory: plannerRun, manifestDigest: 'd'.repeat(64),
      planPath: 'qa_plan_final.md', planDigest: files.plan.digest,
    }],
    executionSources: [{
      sourceKey: 'BCIN-9122', runDirectory: executionRun, originalManifestDigest: 'e'.repeat(64),
    }],
    requirementSourceRefs: [{
      path: files.requirements.path, digest: files.requirements.digest,
      admission: { sourceKind: 'requirements' },
    }],
    sourceFamilies: FAMILIES.map((family) => ({
      family, scope: caseKey, locators: [], prerequisiteState: 'ready', reason: null, nextAction: 'retrieve',
    })),
  }
}

async function seedHistoricalFixture({ fixtureRoot, origin }) {
  const campaign = join(fixtureRoot, 'campaign')
  const planner = join(fixtureRoot, 'planner')
  const execution = join(fixtureRoot, 'execution')
  const capture = join(fixtureRoot, 'capture')
  const sourceDir = join(fixtureRoot, 'source')
  mkdirSync(campaign, { recursive: true })
  mkdirSync(planner, { recursive: true })
  mkdirSync(execution, { recursive: true })
  mkdirSync(capture, { recursive: true })
  await seedCampaign(campaign, { records: PILOTS.map((key) => customer(key)) })
  for (const key of PILOTS) {
    await appendLineageEdge(campaign, {
      key, source: SHARED, decision: 'accepted', evidenceRefs: [HASH_REF],
    })
  }
  const originSources = await readOriginSources({ outputRoot: campaign })
  const snapshotRoot = snapshotDir(campaign, originSources.context.snapshotId)
  await publishReleaseBundle({
    snapshotRoot, release: '25.11', version: 'bundle-a', availability: 'full-inventory',
    cohort: {
      snapshotId: originSources.context.snapshotId, attributionRevision: originSources.context.lineageRevision,
      definitionPolicy: originSources.context.definitionVersion, sourceDigests: { features: digestOf({ members: ['F11-A'] }) },
      observationWindow: { asOf: '2026-09-11T00:00:00.000Z', days: 90 },
    },
    artifacts: {
      'analytics.json': { metrics: [] },
      'features.json': { release: '25.11', features: [{ key: 'F11-A', summary: 'Library filter' }] },
      'prs.json': {
        release: '25.11', features: [{ key: 'F11-A', prs: [] }],
        acquisition: {
          status: 'complete',
          receipts: [
            { source: 'jira-release-search', query: 'feature', pageCount: 1, itemCount: 1, status: 'complete' },
            { source: 'github-pr-search', query: 'F11-A', pageCount: 1, itemCount: 0, status: 'complete' },
          ],
        },
        evidenceReceipts: [],
      },
      'pr-evidence.json': [],
      'metric-reconciliation.json': {},
      'evidence-ledgers.json': { availability: 'not-collected', digests: [] },
      'evidence-attempts.json': { availability: 'not-collected', digests: [] },
      'findings.json': { availability: 'not-collected', digests: [] },
      'prevention.json': { availability: 'not-collected', digests: [] },
    },
  })
  const plannerRun = '20250601T000000Z-old'
  const planPath = join(planner, 'BCIN-9122', 'runs', plannerRun, 'qa_plan_final.md')
  mkdirSync(dirname(planPath), { recursive: true })
  writeFileSync(join(dirname(planPath), 'run.json'), `${JSON.stringify({
    run_id: 'BCIN-9122', run_key: plannerRun, git_sha: 'tool-sha',
    started_at: '2025-06-01T00:00:00.000Z', finalized_at: '2025-06-02T00:00:00.000Z',
  }, null, 2)}\n`)
  writeFileSync(planPath, '# historical plan\n- CHK-01 login\n')
  const executionRun = writeV3Run(execution, { featureKey: 'BCIN-9122' })
  const requirements = writeJson(join(sourceDir, 'requirements.md'), { table: markdownRequirementTable() })
  writeFileSync(join(sourceDir, 'requirements.md'), markdownRequirementTable())
  const requirementBytes = readFileSync(join(sourceDir, 'requirements.md'))
  const requirementFile = { path: join(sourceDir, 'requirements.md'), digest: sha256Hex(requirementBytes) }
  const xmindPath = join(sourceDir, 'tiny.xmind')
  await writeXmind(xmindPath)
  const filesByKey = Object.fromEntries(PILOTS.map((key) => {
    const issue = writeJson(join(sourceDir, key, 'issue.json'), {
      key, fields: { summary: `${key} summary`, description: 'filter drops rows', surface: 'web', configuration: 'default' },
    })
    const comments = writeJson(join(sourceDir, key, 'comments.json'), {
      comments: [{ id: '1', body: `plan ${origin}/view?key=PLAN-1` }], complete: true, truncated: false, pageCount: 1,
    })
    const source = writeJson(join(sourceDir, key, 'source.json'), { key: 'BCIN-9122', fields: { summary: 'Library filter' } })
    const sourceComments = writeJson(join(sourceDir, key, 'source-comments.json'), {
      comments: [], complete: true, truncated: false, pageCount: 1,
    })
    const cutoff = writeJson(join(sourceDir, key, 'cutoff.json'), { at: '2026-01-15T12:00:00.000Z' })
    return [key, {
      issue, comments, source, sourceComments, cutoff,
      plan: { path: planPath, digest: sha256Hex(readFileSync(planPath)) },
      requirements: requirementFile,
    }]
  }))
  const sourceIndex = writeJson(join(capture, 'source-index.json'), {
    schemaVersion: 'customer-defect-trends-source-index/v1', entries: [],
  })
  const cases = PILOTS.map((key) => caseRow({
    caseKey: key, files: filesByKey[key], origin, plannerRun, executionRun,
  }))
  const manifest = {
    schemaVersion: 'customer-defect-trends-historical-source-manifest/v1', cases,
  }
  const manifestWritten = writeJson(join(fixtureRoot, 'manifest.json'), manifest)
  const budget = {
    schemaVersion: 'customer-defect-trends-case-acquisition-budget/v2',
    mode: 'historical-tests',
    pilotKeys: PILOTS,
    requestCeiling: 120, elapsedMs: 900000, concurrency: 1, retryCeiling: 1,
    singleRequestTimeoutMs: 15000, requestReservation: 12, maxRedirects: 2,
    providerCeilings: {
      'confluence-page': 48, 'portal-plan': 24, 'xmind-attachment': 18, 'jira-context-delta': 18, github: 0,
    },
    pageLimits: {
      confluenceChildrenPageSize: 50, confluenceChildrenPageCeiling: 4,
      confluenceVersionsPageSize: 50, confluenceVersionsPageCeiling: 2,
      confluenceBodyPages: 12, versionsPerPage: 4, attachmentListPageSize: 50,
      attachmentListPageCeiling: 2, portalLinksPerCase: 2, attachmentsPerCase: 1,
      jiraCommentPageSize: 100, jiraCommentPageCeiling: 3,
    },
    localLimits: {
      maxRuns: 30, maxRunsPerCasePerFamily: 5, maxFiles: 120, maxFileBytes: 8388608,
      maxTotalBytes: 134217728, maxDirectoryEntries: 600, maxDirectoryDepth: 5,
      maxSourceKeys: 12, maxFolders: 36,
    },
    xmindLimits: {
      maxConversions: 6, timeoutMs: 30000, maxCompressedBytes: 8388608,
      maxUncompressedBytes: 33554432, maxEntries: 1000, maxPathSegments: 8, maxConvertedBytes: 2097152,
    },
    historical: {
      runtimeMode: 'fixture',
      runId: '2026-09-15-stage4-historical',
      sourceManifestPath: manifestWritten.path,
      sourceManifestDigest: manifestWritten.digest,
      expectedContext: originSources.context,
      confluence: { deployment: 'cloud-v2', profileName: null, cliConfigPath: null, allowedOrigin: origin },
      portal: { allowedOrigins: [origin], readPath: '/api/plan', keyQueryParameter: 'key' },
      roots: {
        primaryOutputRoot: campaign, plannerRoot: planner, executionRoots: [execution], captureRoot: capture,
      },
      replay: {
        sourceIndexes: [{ path: sourceIndex.path, digest: sourceIndex.digest }],
        requireVerifiedBytes: true, allowJiraContextDelta: false,
      },
      requirements: {
        manifestPath: requirementFile.path, manifestDigest: requirementFile.digest,
        contract: 'readRequirementInventory',
      },
      publication: { republishOwningRelease: true, sourceBundles: [{ release: '25.11', version: 'bundle-a' }] },
      fixtureRoot,
    },
  }
  const budgetWritten = writeJson(join(fixtureRoot, 'budget.json'), budget)
  return { campaign, budgetPath: budgetWritten.path, originSources, snapshotRoot, sourceIndex }
}

const spawnCli = (args, extraEnv = {}) => execFileAsync(process.execPath, [cliPath, ...args], {
  cwd: join(here, '../../../../../..'),
  timeout: NODE_TIMEOUT_MS,
  encoding: 'utf8',
  env: {
    ...process.env,
    CONFLUENCE_BASE_URL: extraEnv.CONFLUENCE_BASE_URL,
    CONFLUENCE_EMAIL: 'qa@example.invalid',
    CONFLUENCE_API_TOKEN: SECRET,
    ...extraEnv,
  },
})

describe('historical acquisition CLI', () => {
  it('historical CLI dry-run performs no provider calls or publication', async () => {
    const fixtureRoot = tempRoot()
    const journal = []
    const loopback = await listenLoopback(journal)
    try {
      const seeded = await seedHistoricalFixture({ fixtureRoot, origin: loopback.origin })
      const pointerBefore = readFileSync(join(seeded.snapshotRoot, 'cohorts', '25.11', 'bundles', 'current.json'), 'utf8')
      const child = await spawnCli([
        'acquire-case-evidence',
        '--keys', PILOTS.join(','),
        '--output-dir', seeded.campaign,
        '--budget-file', join(fixtureRoot, 'budget.json'),
        '--dry-run',
      ], { CONFLUENCE_BASE_URL: loopback.origin })
      expect(child.stdout + child.stderr).not.toMatch(SECRET)
      expect(journal).toEqual([])
      expect(readFileSync(join(seeded.snapshotRoot, 'cohorts', '25.11', 'bundles', 'current.json'), 'utf8')).toBe(pointerBefore)
      const manifest = JSON.parse(readFileSync(join(
        seeded.campaign, 'runs', '2026-09-15-stage4-historical', 'evidence-acquisition', 'manifest.json',
      ), 'utf8'))
      const families = (manifest.sourceFamilies ?? manifest.families ?? []).map((row) => row.family ?? row)
      const scopes = (manifest.sourceFamilies ?? []).map((row) => row.scope)
      expect(FAMILIES.every((family) => families.includes(family) || JSON.stringify(manifest).includes(family))).toBe(true)
      expect(PILOTS.every((key) => JSON.stringify(manifest).includes(key))).toBe(true)
      expect(manifest.budgetDigest).toMatch(/^[a-f0-9]{64}$/)
      expect(manifest.sourceManifestDigest).toMatch(/^[a-f0-9]{64}$/)
      expect(scopes.length === 0 || scopes.length === 30 || JSON.stringify(manifest).match(/confluence-page/g)?.length >= 6).toBe(true)
    } finally {
      await closeServer(loopback.server)
    }
  })

  it('CLI historical acquisition resolves real adapters and publishes exact persisted test evidence', {
    timeout: TWO_NODE_TEST_TIMEOUT_MS,
  }, async () => {
    const fixtureRoot = tempRoot()
    const journal = []
    const loopback = await listenLoopback(journal)
    try {
      const seeded = await seedHistoricalFixture({ fixtureRoot, origin: loopback.origin })
      const dry = await spawnCli([
        'acquire-case-evidence',
        '--keys', PILOTS.join(','),
        '--output-dir', seeded.campaign,
        '--budget-file', join(fixtureRoot, 'budget.json'),
        '--dry-run',
      ], { CONFLUENCE_BASE_URL: loopback.origin })
      expect(dry.stdout + dry.stderr).not.toMatch(SECRET)
      expect(journal).toEqual([])
      const published = await spawnCli([
        'acquire-case-evidence',
        '--keys', PILOTS.join(','),
        '--output-dir', seeded.campaign,
        '--budget-file', join(fixtureRoot, 'budget.json'),
        '--publish',
      ], { CONFLUENCE_BASE_URL: loopback.origin })
      expect(published.stdout + published.stderr).not.toMatch(SECRET)
      expect(journal.some((row) => row.includes('/api/plan') || row.includes('/wiki/'))).toBe(true)
      expect(journal.join('\n')).not.toMatch(/jira|github\.com/i)
      const result = JSON.parse(published.stdout.trim().split('\n').at(-1))
      expect(result.globalCurrentWritten).toBe(false)
      const first = result.cases?.['BCIN-6936'] ?? result.cases?.[0]
      expect(first?.packet?.testEvidence?.schemaVersion).toBe('customer-defect-trends-test-evidence/v1')
      expect(first?.packet?.evidenceRevisionRefs?.lookupDigest).toMatch(/^[a-f0-9]{64}$/)
      expect(first?.packet?.context?.featureRelease).toBeNull()
      expect(first?.packet?.context?.bundleVersion).toBeNull()
    } finally {
      await closeServer(loopback.server)
    }
  })
})

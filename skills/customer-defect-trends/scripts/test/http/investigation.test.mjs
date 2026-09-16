import { afterEach, describe, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { describeTwoByTwo } from '../../lib/analytics/findings.mjs'
import { goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import {
  AS_OF,
  WINDOW_DAYS,
  freezeCensus,
  outcomeCensus,
} from '../analytics/fixtures/cohorts.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { createInvestigationHandlers, dispatchInvestigationRead } from '../../lib/http/investigation.mjs'
import { buildDriverDossier } from '../../lib/investigation/dossier.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { publishReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { readCurrent, writeCurrent } from '../../lib/refresh/pointer.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { baseRefresh, tempRoot } from '../refresh/harness.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/
const SNAPSHOT = 'snap-a2-http'
const opened = []
const dirs = []

const listen = async (options) => {
  const server = createTrendsServer(options)
  opened.push(server)
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

const json = async (base, path) => {
  const response = await fetch(`${base}${path}`)
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

const investigationBundle = () => {
  const finding = describeTwoByTwo({ rows: goldenTwoByTwoRows() })
  return {
    batch: {
      selected: [{ familyId: 'fam-width' }],
      cases: [{ familyId: 'fam-width', status: 'inconclusive' }],
    },
    findings: { twoByTwo: finding },
    dossiers: [
      buildDriverDossier({
        familyId: 'fam-width',
        finding,
        names: ['Acme Fixture Co'],
        evidence: { notes: 'Acme Fixture Co INC12345 SN999' },
      }),
    ],
  }
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('GET /api/investigation same-snapshot pin', () => {
  it('selected release list and detail serve three claim collections from the persisted findings envelope', async () => {
    const outputRoot = tempRoot(dirs)
    const bundleVersion = 'bundle-findings-v2'
    const findingEnvelope = {
      schemaVersion: 'customer-defect-trends-findings/v2',
      readiness: {
        sourceObservations: { status: 'captured', reason: null, sourceDigests: [] },
        associations: { status: 'captured', reason: null, sourceDigests: [] },
        caseMechanisms: { status: 'captured', reason: null, sourceDigests: [] },
      },
      sourceObservations: [{
        findingId: 'source-observation:25.12:earlier-release',
        claimKind: 'source-observation',
        supportedCount: 6,
        total: 67,
      }],
      associations: [{
        findingId: 'association:golden-scope',
        familyId: 'FAM-ASSOCIATION',
        claimKind: 'association',
        table: { n11: 1, n10: 1, n01: 1, n00: 1, riskDifference: 0, riskRatio: 1 },
      }],
      caseMechanisms: [{
        findingId: 'introduction:CASE-1',
        familyId: 'FAM-1',
        caseKey: 'CASE-1',
        claimKind: 'introduction',
        proofStatus: 'proven',
        evidenceRefs: ['sha256:proof-one'],
      }],
    }
    const artifacts = {
      'analytics.json': {
        metrics: [],
        investigation: {
          dossiers: [{ familyId: 'FAM-1', claimKind: 'association', proofStatus: 'absent' }],
        },
      },
      'features.json': { release: '25.12', features: [] },
      'prs.json': { features: [] },
      'pr-evidence.json': [],
      'metric-reconciliation.json': {},
      'evidence-ledgers.json': {},
      'evidence-attempts.json': {},
      'findings.json': findingEnvelope,
      'prevention.json': {},
    }
    await publishReleaseBundle({
      snapshotRoot: snapshotDir(outputRoot, SNAPSHOT),
      release: '25.12',
      version: bundleVersion,
      availability: 'full-inventory',
      artifacts,
      cohort: {
        snapshotId: SNAPSHOT,
        attributionRevision: 'lineage-findings-v2',
        definitionPolicy: 'policy-findings-v2',
        sourceDigests: { features: 'source-findings-v2' },
        observationWindow: { asOf: '2026-09-16T00:00:00.000Z', days: 90 },
      },
    })
    await writeCurrent(outputRoot, {
      snapshotId: SNAPSHOT,
      reviewRevision: 5,
      publishedAt: '2026-09-16T00:00:00.000Z',
    })
    const { base } = await listen(createTrendsHttpOptions({ outputRoot }))

    const list = await json(base, `/api/investigation?release=25.12&bundleVersion=${bundleVersion}`)
    expect(list.response.status).toBe(200)
    expect(list.body).toMatchObject({
      snapshotId: SNAPSHOT,
      sourceObservations: [{ claimKind: 'source-observation', supportedCount: 6 }],
      findings: [{ claimKind: 'association', familyId: 'FAM-ASSOCIATION' }],
      caseMechanisms: [{
        claimKind: 'introduction',
        familyId: 'FAM-1',
        proofStatus: 'proven',
        evidenceRefs: ['sha256:proof-one'],
      }],
      claimReadiness: {
        sourceObservations: { status: 'captured' },
        associations: { status: 'captured' },
        caseMechanisms: { status: 'captured' },
      },
    })
    expect(list.text).not.toMatch(LEAKAGE)
    const detail = await json(base, `/api/investigation/FAM-1?release=25.12&bundleVersion=${bundleVersion}`)
    expect(detail.body).toMatchObject({
      snapshotId: SNAPSHOT,
      familyId: 'FAM-1',
      claimKind: 'introduction',
      proofStatus: 'proven',
    })
    expect(detail.text).not.toMatch(LEAKAGE)
    const missing = await json(base, `/api/investigation/FAM-MISSING?release=25.12&bundleVersion=${bundleVersion}`)
    expect(missing.body).toEqual({ error: 'investigation_missing' })
    const stale = await json(base, '/api/investigation/FAM-1?release=25.12&bundleVersion=stale-version')
    expect(stale.body).toEqual({ error: 'stale_release_selection' })
    const staleList = await json(base, '/api/investigation?release=25.12&bundleVersion=stale-version')
    expect(staleList.body).toEqual({ error: 'stale_release_selection' })
  })

  it('uses the selected release bundle for colliding finding keys', async () => {
    const seen = []
    const handlers = createInvestigationHandlers({
      current: { snapshotId: SNAPSHOT },
      readInvestigation: async (release, bundleVersion) => {
        seen.push({ release, bundleVersion })
        return { dossiers: [{ familyId: 'shared', evidence: { owner: bundleVersion } }] }
      },
    })
    const response = await dispatchInvestigationRead(handlers, {
      method: 'GET', url: '/api/investigation/shared?release=25.12&bundleVersion=bundle-25.12',
    })
    expect(response).toMatchObject({ familyId: 'shared', evidence: { owner: 'bundle-25.12' } })
    await expect(dispatchInvestigationRead(handlers, {
      method: 'GET', url: '/api/investigation/shared?release=25.12',
    })).resolves.toEqual({ error: 'stale_release_selection' })
    expect(seen).toEqual([{ release: '25.12', bundleVersion: 'bundle-25.12' }])
  })

  it('pins the same snapshotId as /api/metrics, returns dossier detail, 404s investigation_missing, and leaks no customer fields', async () => {
    const analytics = computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      snapshotId: SNAPSHOT,
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
    })
    const investigation = investigationBundle()
    const { base } = await listen({
      current: { snapshotId: SNAPSHOT, reviewRevision: 4 },
      readMetrics: async () => analytics,
      readInvestigation: async () => investigation,
      readProjection: async () => ({ schemaVersion: 'unused' }),
      readCustomerIndex: async () => ({
        entries: [{ key: 'BCFR-T001', customers: ['Acme Fixture Co'], hasServiceNowCase: true }],
      }),
    })
    const metrics = await json(base, '/api/metrics')
    const list = await json(base, '/api/investigation')
    expect(list.response.status).toBe(200)
    expect(list.body.snapshotId).toBe(SNAPSHOT)
    expect(list.body.reviewRevision).toBe(4)
    expect(list.body.snapshotId).toBe(metrics.body.snapshotId)
    expect(list.body.reviewRevision).toBe(metrics.body.reviewRevision)
    expect(list.body.findings).toEqual([
      expect.objectContaining({ claimKind: 'association', riskDifference: 25, riskRatio: 6 }),
    ])
    expect(list.body.batch.selected.value).toBe(1)
    expect(list.text).not.toMatch(LEAKAGE)
    const detail = await json(base, '/api/investigation/fam-width')
    expect(detail.response.status).toBe(200)
    expect(detail.body.snapshotId).toBe(SNAPSHOT)
    expect(detail.body.familyId).toBe('fam-width')
    expect(detail.body.claimKind).toBe('association')
    expect(detail.text).not.toMatch(LEAKAGE)
    const missing = await json(base, '/api/investigation/not-a-family')
    expect(missing.response.status).toBe(404)
    expect(missing.body).toEqual({ error: 'investigation_missing' })
  })

  it('GET /api/investigation after runRefresh pins CURRENT snapshotId with no leakage', async () => {
    const outputRoot = tempRoot(dirs)
    const finding = describeTwoByTwo({ rows: goldenTwoByTwoRows() })
    const published = await runRefresh(baseRefresh(outputRoot, {
      analyticsInput: {
        findings: freezeFindings(goldenFamilies()),
        census: freezeCensus(outcomeCensus()),
        cutoffAt: GOLDEN_CUTOFF_AT,
        asOf: AS_OF,
        windowDays: WINDOW_DAYS,
        sourceDigests: { findings: 'abc' },
        investigation: {
          batch: {
            selected: [{ familyId: 'fam-width' }],
            cases: [{ familyId: 'fam-width', status: 'inconclusive' }],
          },
          dossiers: [buildDriverDossier({ familyId: 'fam-width', finding })],
        },
      },
    }))
    const current = await readCurrent(outputRoot)
    expect(current.snapshotId).toBe(published.snapshotId)
    const { base } = await listen(createTrendsHttpOptions({ outputRoot }))
    const metrics = await json(base, '/api/metrics')
    const list = await json(base, '/api/investigation')
    expect(list.response.status).toBe(200)
    expect(list.body.snapshotId).toBe(current.snapshotId)
    expect(list.body.reviewRevision).toBe(current.reviewRevision)
    expect(list.body.snapshotId).toBe(metrics.body.snapshotId)
    expect(list.text).not.toMatch(LEAKAGE)
    const detail = await json(base, '/api/investigation/fam-width')
    expect(detail.body.snapshotId).toBe(current.snapshotId)
    expect(detail.body.familyId).toBe('fam-width')
    expect(detail.text).not.toMatch(LEAKAGE)
  })
})

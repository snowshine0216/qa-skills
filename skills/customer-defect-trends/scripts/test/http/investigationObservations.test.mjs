import { describe, expect, it, onTestFinished } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { writeIssuePreview } from '../../lib/customer/preview.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { appendLineageEdge } from '../../lib/introduction/history.mjs'
import { writeRecord } from '../../lib/record/persist.mjs'
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
import { publishReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/
const ORIGIN_SNAPSHOT = 'snap-s24-investigation'
const HASH_REF = `sha256:${'a'.repeat(64)}`
const EARLIER_KEYS = Object.freeze(['BCDA-9507', 'BCED-4705'])
const PENDING_KEY = 'BCFR-P001'

const tempCampaign = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-investigation-observations-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const listen = async (outputRoot) => {
  const server = createTrendsServer(createTrendsHttpOptions({ outputRoot }))
  onTestFinished(() => new Promise((resolve) => server.close(resolve)))
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return `http://127.0.0.1:${server.address().port}`
}

const json = async (base, path) => {
  const response = await fetch(`${base}${path}`)
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

async function writeCoverage(published, activeKeys) {
  await writeJsonAtomic(join(published, 'population.json'), {
    schemaVersion: 'customer-defect-trends-population/v1', snapshotId: ORIGIN_SNAPSHOT,
    activeKeys, digest: digestOf([...activeKeys].toSorted()),
  })
  await writeJsonAtomic(join(published, 'refresh-manifest.json'), {
    schemaVersion: 'customer-defect-trends-refresh-manifest/v1', snapshotId: ORIGIN_SNAPSHOT,
    reviewRevision: 4, digest: `manifest-${ORIGIN_SNAPSHOT}`, refreshStatus: 'published',
    assessmentIntegrated: true, assessmentStatus: 'complete', fullRefreshComplete: true,
  })
  await writeJsonAtomic(join(published, 'receipts', 'search.json'), {
    schemaVersion: 'customer-defect-trends-source-receipt/v1', complete: true,
    itemCount: activeKeys.length,
  })
}

async function seed(outputRoot) {
  const activeKeys = [...EARLIER_KEYS, PENDING_KEY]
  await writeCurrent(outputRoot, { snapshotId: ORIGIN_SNAPSHOT, reviewRevision: 4 })
  const published = snapshotDir(outputRoot, ORIGIN_SNAPSHOT)
  for (const key of activeKeys) await writeRecord(published, trendsRecord({
    key, project: key.split('-')[0], reportBuild: 'MicroStrategy ONE December 2025',
  }))
  await writeCoverage(published, activeKeys)
  await writeIssuePreview(published, activeKeys.map((key) => ({
    key, summary: `Synthetic ${key}`, status: 'Done', customers: ['Fixture Customer'],
  })))
  for (const [index, key] of EARLIER_KEYS.entries()) await appendLineageEdge(outputRoot, {
    key, source: { kind: 'defect', id: `DE332${index + 316}`, release: '25.08' },
    decision: 'accepted', evidenceRefs: [HASH_REF],
  })
  return published
}

const bundleObservation = () => ({
  scope: {
    kind: 'report-build', reportBuild: '25.12', origin: 'earlier-release',
    populationIds: [...EARLIER_KEYS, PENDING_KEY],
  },
  contributorIds: [...EARLIER_KEYS], unknownIds: [PENDING_KEY],
  knownOrigin: 2, reviewed: 2, total: 3,
  supportingEvidence: [], contradictingEvidence: [],
  limitations: ['supporting-evidence-not-collected'],
})

const artifacts = (observation) => ({
  'analytics.json': {
    metrics: [], findings: [],
    investigation: { dossiers: [], findings: [], sourceObservation: observation },
  },
  'features.json': { release: '25.11', features: [{ key: 'FEAT-11' }] },
  'prs.json': { features: [{ key: 'FEAT-11', prs: [] }] },
  'pr-evidence.json': [], 'metric-reconciliation.json': {}, 'evidence-ledgers.json': {},
  'evidence-attempts.json': {}, 'findings.json': {}, 'prevention.json': {},
})

describe('GET /api/investigation source observations', () => {
  it('default investigation exposes origin observations without persisted dossiers', async () => {
    const outputRoot = tempCampaign()
    await seed(outputRoot)
    const list = await json(await listen(outputRoot), '/api/investigation')
    expect(list.response.status).toBe(200)
    expect(list.body.findings).toEqual([])
    expect(list.body.dossiers ?? []).toEqual([])
    expect(Array.isArray(list.body.sourceObservations)).toBe(true)
    const earlier = list.body.sourceObservations.find((row) => row.scope?.origin === 'earlier-release')
    expect(earlier).toMatchObject({
      claimKind: 'source-observation', status: 'supported-observation',
      contributorIds: [...EARLIER_KEYS].toSorted(), unknownCount: 1, total: 3,
    })
    expect(list.body.sourceObservationContext).toEqual(expect.objectContaining({
      snapshotId: ORIGIN_SNAPSHOT, definitionVersion: 'customer-origins/v1', featureRelease: null,
    }))
    expect(list.text).not.toMatch(LEAKAGE)
    expect(JSON.stringify(list.body.sourceObservations)).not.toMatch(/"familyId"|"riskRatio":\s*[1-9]/)
  })

  it('selected bundle observation survives absent comparative evidence', async () => {
    const outputRoot = tempCampaign()
    const published = await seed(outputRoot)
    await publishReleaseBundle({
      snapshotRoot: published, release: '25.11', version: 'obs-partial', availability: 'full-inventory',
      artifacts: artifacts(bundleObservation()),
      cohort: {
        snapshotId: ORIGIN_SNAPSHOT, attributionRevision: 'lineage-obs',
        definitionPolicy: 'policy-v1', sourceDigests: { features: 'features-obs' },
        observationWindow: { asOf: '2026-09-14T00:00:00.000Z', days: 90 },
      },
    })
    const list = await json(
      await listen(outputRoot), '/api/investigation?release=25.11&bundleVersion=obs-partial',
    )
    expect(list.response.status).toBe(200)
    expect(list.body.findings).toEqual([])
    const row = list.body.sourceObservations.find((item) => item.claimKind === 'source-observation')
    expect(row).toMatchObject({
      status: 'supported-observation', contributorIds: [...EARLIER_KEYS].toSorted(),
      unknownCount: 1, total: 3,
    })
    expect(row.scope.origin).toBe('earlier-release')
  })

  it('selected bundle rejects an inconsistent source observation', async () => {
    const outputRoot = tempCampaign()
    const published = await seed(outputRoot)
    await publishReleaseBundle({
      snapshotRoot: published, release: '25.11', version: 'obs-invalid',
      availability: 'full-inventory',
      artifacts: artifacts({ ...bundleObservation(), total: 0 }),
      cohort: {
        snapshotId: ORIGIN_SNAPSHOT, attributionRevision: 'lineage-obs',
        definitionPolicy: 'policy-v1', sourceDigests: { features: 'features-obs' },
        observationWindow: { asOf: '2026-09-14T00:00:00.000Z', days: 90 },
      },
    })
    const list = await json(
      await listen(outputRoot), '/api/investigation?release=25.11&bundleVersion=obs-invalid',
    )
    expect(list.response.status).toBe(200)
    expect(list.body.sourceObservations).toEqual([
      expect.objectContaining({ status: 'unavailable', reason: 'inconsistent-total' }),
    ])
    expect(list.body.sourceObservationState).toEqual({
      status: 'unavailable', reason: 'inconsistent-total',
    })
  })
})

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { METRIC_IDS } from '../../lib/analytics/schema.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { buildAcquisitionReceipt } from '../../lib/evidence/acquisitionReceipt.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { buildReleaseBundleCandidate } from '../../lib/runtime/ingestBundle.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import {
  AS_OF,
  WINDOW_DAYS,
  freezeCensus,
  outcomeCensus,
} from '../analytics/fixtures/cohorts.mjs'

const RELEASES = Object.freeze(['25.12', '25.11', '25.08'])
const SNAPSHOT_ID = 'snap-s5-3-ingest'
const PR_SOURCE_ID = 'github-pr:mstr-kiai/web-dossier#42'
const PR_DIGEST = 'ab'.repeat(32)
const PROXY_LOC = 999
const CANONICAL_CHURN = 15
const dirs = []

const tempRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'cdt-s5-3-ingest-'))
  dirs.push(root)
  return root
}

afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

function receipt(overrides) {
  return buildAcquisitionReceipt({
    sourceLocator: { kind: 'github-pr', key: PR_SOURCE_ID },
    scope: {
      caseKeys: ['BCIN-9446'],
      sourceKeys: ['SRC-1000'],
      complete: true,
      missingDimensions: [],
    },
    query: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 },
    status: 'captured',
    reason: null,
    pageCount: 1,
    itemCount: 1,
    serverHasMore: false,
    truncated: false,
    continuation: null,
    nextAction: null,
    requestCount: 1,
    startedAt: '2026-09-14T00:00:00.000Z',
    finishedAt: '2026-09-14T00:00:01.000Z',
    contentDigests: [{
      representation: 'canonical-provider-json/v1',
      contentDigest: PR_DIGEST,
      byteLength: 24,
      wireBytesDigest: null,
      sanitizedDerivativeDigest: null,
    }],
    resultingFields: ['candidatePrLinks'],
    ...overrides,
  })
}

function canonicalDelivery() {
  return {
    roleEvidence: { linkedChanges: [{ id: 'pr-20507', kind: 'feature' }], cdaProof: { status: 'unproven' } },
    artifactEvidence: {
      manifest: { coverage_contract_version: 2, env_build_identity: { digest: 'build-25.12' } },
      deliveredArtifact: { digest: 'build-25.12' },
    },
    predecessorStatus: 'available',
    predecessor: {
      memberIds: ['build-24.11'],
      files: [{ path: 'src/a.js', kind: 'source', loc: 100 }],
    },
    delivered: {
      memberIds: ['build-25.12'],
      files: [{ path: 'src/a.js', kind: 'source', added: 12, deleted: 3 }],
    },
    acquisitionReason: 'fixture-release-receipt',
  }
}

function completePrs() {
  return {
    acquisition: {
      status: 'complete',
      receipts: [
        { source: 'jira-release-search', query: 'feature', pageCount: 1, itemCount: 1, status: 'complete' },
        { source: 'github-pr-search', query: 'FEAT-1@mstr-kiai', pageCount: 1, itemCount: 1, status: 'complete' },
      ],
    },
    features: [{
      key: 'PROXY-1',
      storyKeys: [],
      prs: [{ owner: 'mstr-kiai', repo: 'web-dossier', number: 42, loc: PROXY_LOC }],
    }],
    evidenceReceipts: [{
      pr: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 },
      capture: { status: 'captured', additions: PROXY_LOC, deletions: 0 },
      completeness: { status: 'complete' },
      revisions: { status: 'complete' },
      role: { role: 'candidate' },
      predecessor: { status: 'available' },
    }],
  }
}

function sourcesFor(release) {
  const captured = receipt({ sourceKind: 'github-pr' })
  const unavailable = receipt({
    sourceKind: 'execution-source',
    sourceLocator: { kind: 'execution-source', key: 'exec-missing' },
    status: 'not-found-in-scope',
    reason: 'no-results-in-complete-scope',
    pageCount: 1,
    itemCount: 0,
    requestCount: 1,
    contentDigests: [],
    resultingFields: ['coverage'],
    query: { method: 'searchExecutions', release },
  })
  const deferred = receipt({
    sourceKind: 'feature-pr-inventory',
    sourceLocator: { kind: 'feature-pr-inventory', key: release },
    status: 'not-attempted',
    reason: 'adapter-unavailable',
    pageCount: 0,
    itemCount: 0,
    requestCount: 0,
    serverHasMore: null,
    query: null,
    nextAction: 'supply-feature-inventory',
    contentDigests: [],
    resultingFields: [],
    scope: {
      caseKeys: ['BCIN-9446'],
      sourceKeys: ['SRC-1000'],
      complete: false,
      missingDimensions: ['feature-pr-inventory'],
    },
  })
  return {
    input: {
      findings: freezeFindings(goldenFamilies()),
      census: freezeCensus(outcomeCensus()),
      snapshotId: SNAPSHOT_ID,
      cutoffAt: GOLDEN_CUTOFF_AT,
      asOf: AS_OF,
      windowDays: WINDOW_DAYS,
      sourceDigests: { findings: 'abc', inventory: 'aa' },
    },
    policy: {
      populationPolicy: 'released-change-census',
      productScope: {
        product: 'Library',
        component: 'dossier',
        artifact: { id: `lib-dossier-${release}`, digest: 'aa'.repeat(32) },
      },
      surfacePolicy: { kind: 'explicit-membership' },
      surfaceMemberships: [],
      window: { days: WINDOW_DAYS, asOf: AS_OF, timeAnchor: 'artifact-delivery' },
    },
    captures: {
      receipts: [captured, unavailable, deferred],
      prCaptures: [{
        sourceId: PR_SOURCE_ID,
        sourceKind: 'github-pr',
        digest: PR_DIGEST,
        receiptIds: [captured.receiptId],
        complete: true,
        body: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42, loc: PROXY_LOC },
      }],
      features: [{ key: 'PROXY-1' }],
      deliveryChurn: canonicalDelivery(),
    },
  }
}

function candidateFor(release) {
  return buildReleaseBundleCandidate({
    snapshotId: SNAPSHOT_ID,
    release,
    config: { reportBuildScope: 'Library' },
    sources: sourcesFor(release),
    prs: completePrs(),
    lineage: [],
    introductions: [],
  })
}

function sourceObservationInput() {
  const contributors = ['BCDA-8111', 'BCDA-8112', 'BCDA-9507', 'BCED-4705', 'BCIN-6936', 'BCIN-6968']
  const otherKnown = ['BCDA-8065', 'BCDA-8120', 'BCED-4942']
  const unknownIds = [
    'BCFR-4871',
    ...Array.from({ length: 57 }, (_, index) => `BCFR-P${String(index + 1).padStart(3, '0')}`),
  ]
  return {
    scope: {
      kind: 'report-build', reportBuild: '25.12', origin: 'earlier-release',
      bucketDefinition: 'accepted earlier-release source',
    },
    populationIds: [...contributors, ...otherKnown, ...unknownIds],
    contributorIds: contributors,
    unknownIds,
    knownOrigin: 9,
    reviewed: 10,
    total: 67,
    sourceDigests: ['sha256:source-observation'],
    limitations: ['accepted source linkage is not CDA proof'],
    nextCheck: 'capture artifact containment',
  }
}

function idsOf(part, packed = []) {
  if (Array.isArray(part?.ids) && part.ids.length > 0) return [...part.ids]
  return [...packed]
}

describe('persisted source evidence', () => {
  it('persisted source evidence publishes all 24 canonical metrics with exact source dispositions', async () => {
    const snapshotRoot = tempRoot()
    const published = []
    for (const release of RELEASES) {
      const candidate = candidateFor(release)
      await publishReleaseBundle({ snapshotRoot, release, ...candidate })
      published.push(await readReleaseBundle(snapshotRoot, release))
    }

    for (const bundle of published) {
      const analytics = bundle.artifacts['analytics.json']
      const reconciliation = bundle.artifacts['metric-reconciliation.json']
      const ids = analytics.metrics.map((metric) => metric.metricId)
      expect(new Set(ids).size).toBe(24)
      expect(ids.sort()).toEqual([...METRIC_IDS].sort())
      expect(analytics.sourceFieldMap?.length).toBeGreaterThan(0)
      const receiptIds = new Set((analytics.metrics[0].readiness?.receiptIds ?? []))
      for (const field of analytics.sourceFieldMap) {
        const mapped = analytics.metrics[0].readiness?.limiting?.some((row) => (
          row.fieldPath === field.fieldPath && row.sourceKind === field.sourceKind
        ))
        expect(field.receiptIds?.length > 0 || mapped || receiptIds.size > 0).toBe(true)
      }

      const churn = analytics.metrics.find((metric) => metric.metricId === 'delivered-code-churn')
      expect(churn.measurementKind).not.toBe('captured-pr-sum')
      expect(churn.value).toBe(CANONICAL_CHURN)
      expect(churn.value).not.toBe(PROXY_LOC)
      const proxy = (analytics.inventoryFacts ?? []).find((row) => row.measurementKind === 'captured-pr-sum')
      expect(proxy).toMatchObject({ status: 'computed', value: PROXY_LOC, measurementKind: 'captured-pr-sum' })

      const withheld = analytics.metrics.filter((metric) => (
        metric.status === 'withheld' || metric.status === 'deferred' || metric.status === 'uncertified'
      ))
      expect(withheld.length).toBeGreaterThan(0)
      expect(withheld.every((metric) => metric.value !== 0 && metric.value == null)).toBe(true)
      expect(analytics.metrics.find((metric) => metric.metricId === 'customer-first-discovery-share')).toMatchObject({
        status: 'deferred',
        value: null,
        readiness: expect.objectContaining({ status: 'deferred' }),
      })

      const packedId = Object.keys(analytics.memberships ?? {})[0]
      expect(packedId).toBeTruthy()
      const packedMetric = analytics.metrics.find((metric) => metric.metricId === packedId)
      const packed = analytics.memberships[packedId]
      const numeratorIds = idsOf(packedMetric.numerator, packed.numeratorIds)
      const denominatorIds = idsOf(packedMetric.denominator, packed.denominatorIds)
      expect(numeratorIds.length).toBeGreaterThan(16)
      expect(packedMetric.numerator.ids).toBeUndefined()
      expect(packedMetric.numerator.membershipDigest).toBe(digestOf([...numeratorIds].sort()))
      const reconRow = reconciliation.metrics.find((row) => row.metricId === packedId)
      expect(reconRow.numeratorIds).toEqual([...numeratorIds].sort())
      expect(reconRow.denominatorIds).toEqual([...denominatorIds].sort())
      expect(analytics.metrics.every((metric) => typeof metric.scopeDigest === 'string' && metric.scopeDigest.length === 64)).toBe(true)
      expect(analytics.metrics.every((metric) => Array.isArray(metric.sourceIds))).toBe(true)
    }
  })

  it('release bundle persists a findings v2 envelope whose digest and observation survive the persisted reader round-trip', async () => {
    const snapshotRoot = tempRoot()
    const sources = sourcesFor('25.12')
    const candidate = buildReleaseBundleCandidate({
      snapshotId: SNAPSHOT_ID,
      release: '25.12',
      config: { reportBuildScope: 'Library' },
      sources: {
        ...sources,
        input: {
          ...sources.input,
          investigation: { sourceObservation: sourceObservationInput() },
        },
      },
      prs: completePrs(),
      lineage: [],
      introductions: [],
    })

    await publishReleaseBundle({ snapshotRoot, release: '25.12', ...candidate })
    const bundle = await readReleaseBundle(snapshotRoot, '25.12')
    const envelope = bundle.artifacts['findings.json']

    expect(bundle.availability).toBe(candidate.availability)
    expect(bundle.manifest.artifacts['findings.json']).toBe(digestOf(envelope))
    expect(envelope.sourceObservations[0]).toMatchObject({
      supportedCount: 6,
      unknownCount: 58,
      total: 67,
    })
    expect(envelope.associations).toEqual([])
    expect(envelope.caseMechanisms).toEqual([])
    expect(envelope.readiness.associations.status).toBe('not-collected')
    expect(envelope.readiness.caseMechanisms.status).toBe('not-collected')
  })
})

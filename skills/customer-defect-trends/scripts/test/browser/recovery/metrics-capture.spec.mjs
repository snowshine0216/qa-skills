import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { readJson, writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import { expect, test } from '@playwright/test'
import { METRIC_IDS } from '../../../lib/analytics/schema.mjs'
import { simultaneousRiskBounds } from '../../../lib/analytics/uncertainty.mjs'
import { buildAcquisitionReceipt } from '../../../lib/evidence/acquisitionReceipt.mjs'
import { managerProjectionPath } from '../../../lib/projection/write.mjs'
import { publishReleaseBundle } from '../../../lib/refresh/releaseBundle.mjs'
import { buildReleaseBundleCandidate } from '../../../lib/runtime/ingestBundle.mjs'
import { GOLDEN_CUTOFF_AT, finding, freezeFindings } from '../../analytics/fixtures/families.mjs'
import { AS_OF, WINDOW_DAYS, freezeCensus, outcomeCensus } from '../../analytics/fixtures/cohorts.mjs'
import { startPersistedServer } from './persisted-server.mjs'
import {
  RELEASES, attachStage5Capture, captureComparisonSurface, captureMode, captureReleaseMetrics,
  captureServedAssets, isolatedCaptureShouldAttach, openManager, openMetricDrawer, openReleasedChanges,
  requestedTarget,
} from './stage5-capture-helpers.mjs'

const PREFIX = Object.freeze({ '25.12': 'T12', '25.11': 'T11', '25.08': 'T08' })
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const receipt = (overrides) => buildAcquisitionReceipt({
  sourceLocator: { kind: 'github-pr', key: 'github-pr:mstr-kiai/web-dossier#42' },
  scope: { caseKeys: ['BCIN-9446'], sourceKeys: ['SRC-1000'], complete: true, missingDimensions: [] },
  query: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 }, status: 'captured', reason: null,
  pageCount: 1, itemCount: 1, serverHasMore: false, truncated: false, continuation: null, nextAction: null,
  requestCount: 1, startedAt: '2026-09-14T00:00:00.000Z', finishedAt: '2026-09-14T00:00:01.000Z',
  contentDigests: [{ representation: 'canonical-provider-json/v1', contentDigest: 'ab'.repeat(32), byteLength: 24, wireBytesDigest: null, sanitizedDerivativeDigest: null }],
  resultingFields: ['candidatePrLinks'], ...overrides,
})
const packed = (prefix) => freezeFindings([
  ...Array.from({ length: 21 }, (_, index) => finding({ id: `${prefix}-${String(index + 1).padStart(2, '0')}`, channel: 'test' })),
  finding({ id: `${prefix}-C01`, channel: 'customer' }),
])
const cells = (tag) => ({
  n11: { ids: [`${tag}-n11`], count: 1 }, n10: { ids: [`${tag}-n10`], count: 1 },
  n01: { ids: [], count: 0 }, n00: { ids: [`${tag}-n00a`, `${tag}-n00b`], count: 2 },
})
const dossier = (familyId, surface, kind, tag, eligibility) => ({
  familyId, hypothesisId: 'missing-contract-validation', claimKind: 'association', nEligible: 4,
  comparison: {
    cells: cells(tag), demonstrationKind: kind, surface,
    exclusions: [{ id: `${tag}-immature`, reason: 'immature' }],
    eligibility, uncertainty: { ...simultaneousRiskBounds({ n11: 1, n10: 1, n01: 0, n00: 2 }, { familywiseAlpha: 0.05, armCount: 2 }), eligibility },
  },
})

function sourcesFor(snapshotId, release, prefix) {
  const captured = receipt({ sourceKind: 'github-pr' })
  return {
    input: {
      findings: packed(prefix), census: freezeCensus(outcomeCensus()), snapshotId,
      cutoffAt: GOLDEN_CUTOFF_AT, asOf: AS_OF, windowDays: WINDOW_DAYS, sourceDigests: { findings: prefix, inventory: 'aa' },
    },
    policy: {
      populationPolicy: 'released-change-census',
      productScope: { product: 'Library', component: 'dossier', artifact: { id: release, digest: 'aa'.repeat(32) } },
      surfacePolicy: { kind: 'explicit-membership' }, surfaceMemberships: [],
      window: { days: WINDOW_DAYS, asOf: AS_OF, timeAnchor: 'artifact-delivery' },
    },
    captures: {
      receipts: [captured],
      prCaptures: [{ sourceId: 'github-pr:mstr-kiai/web-dossier#42', sourceKind: 'github-pr', digest: 'ab'.repeat(32), receiptIds: [captured.receiptId], complete: true, body: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42, loc: 12 } }],
      features: [{ key: `${prefix}-FEAT` }],
      deliveryChurn: {
        roleEvidence: { linkedChanges: [{ id: 'pr-20507', kind: 'feature' }], cdaProof: { status: 'unproven' } },
        artifactEvidence: { manifest: { coverage_contract_version: 2, env_build_identity: { digest: `build-${release}` } }, deliveredArtifact: { digest: `build-${release}` } },
        predecessorStatus: 'available', predecessor: { memberIds: ['build-24.11'], files: [{ path: 'src/a.js', kind: 'source', loc: 100 }] },
        delivered: { memberIds: [`build-${release}`], files: [{ path: 'src/a.js', kind: 'source', added: 12, deleted: 3 }] },
        acquisitionReason: 'fixture-release-receipt',
      },
    },
  }
}

async function publishSeed(snapshotRoot, snapshotId) {
  for (const release of RELEASES) {
    const prefix = PREFIX[release]
    const candidate = buildReleaseBundleCandidate({
      snapshotId, release, config: { reportBuildScope: 'Library' }, lineage: [], introductions: [],
      sources: sourcesFor(snapshotId, release, prefix),
      prs: {
        acquisition: { status: 'complete', receipts: [{ source: 'jira-release-search', query: 'feature', pageCount: 1, itemCount: 1, status: 'complete' }] },
        features: [{ key: `${prefix}-FEAT`, storyKeys: [], prs: [{ owner: 'mstr-kiai', repo: 'web-dossier', number: 42, loc: 12 }] }],
        evidenceReceipts: [{ pr: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 }, capture: { status: 'captured', additions: 12, deletions: 0 }, completeness: { status: 'complete' }, revisions: { status: 'complete' }, role: { role: 'candidate' }, predecessor: { status: 'available' } }],
      },
    })
    const analytics = candidate.artifacts['analytics.json']
    const decorated = {
      ...candidate,
      artifacts: {
        ...candidate.artifacts,
        'analytics.json': {
          ...analytics,
          investigation: {
            ...(analytics.investigation ?? {}),
            dossiers: [
              dossier('hermetic-eligible', 'Library-Report', 'hermetic-demonstration', `${prefix}-H`, { status: 'eligible', reason: null }),
              dossier('release-incompatible', 'Library-Dossier', 'release-evidence', `${prefix}-R`, { status: 'not-evaluable', reason: 'inference-not-eligible' }),
            ],
          },
        },
      },
    }
    await publishReleaseBundle({ snapshotRoot, release, ...decorated })
    await mkdir(join(snapshotRoot, 'cohorts', release), { recursive: true })
    await writeJsonAtomic(join(snapshotRoot, 'cohorts', release, 'features.json'), decorated.artifacts['features.json'])
  }
  const path = managerProjectionPath(snapshotRoot)
  const projection = await readJson(path, null)
  await writeJsonAtomic(path, { ...projection, featureRelease: '25.12' })
}

let harness
let outputRoot
let targetUrl

test.beforeAll(async () => {
  const target = requestedTarget()
  if (captureMode() === 'live') { targetUrl = target.href; return }
  if (await isolatedCaptureShouldAttach({ mode: captureMode(), targetUrl: target.href })) {
    targetUrl = target.href
    return
  }
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-stage5-'))
  harness = await startPersistedServer({ outputRoot, host: target.hostname, port: Number(target.port) })
  await publishSeed(harness.paths.snapshotRoot, harness.identity.snapshotId)
  expect(new URL(harness.url).href).toBe(target.href)
  targetUrl = harness.url
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

function identityOf(assets) {
  return {
    staticSha: assets.index.sha256,
    candidateRevision: process.env.CDT_RECOVERY_CANDIDATE_REVISION ?? assets.index.sha256,
    source: 'http-get', url: targetUrl,
  }
}

test('S5-METRIC-FULFILLMENT', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await openManager(page, targetUrl)
  await openReleasedChanges(page)
  const captures = []
  for (const release of RELEASES) {
    captures.push(await captureReleaseMetrics(page, release))
    await openMetricDrawer(page, 'test-customer-defect-ratio')
    await expect(page.locator('[data-members]')).toHaveAttribute('data-members-release', release)
    await page.screenshot({ path: testInfo.outputPath(`metrics-${release}.png`), fullPage: true })
  }
  expect(captures).toHaveLength(3)
  expect(captures.every((row) => row.metricIds.length === METRIC_IDS.length)).toBe(true)
  const assets = await captureServedAssets(page, targetUrl)
  await attachStage5Capture(page, testInfo, {
    identity: identityOf(assets), assets, metricsApi: captures, comparisonApi: { deferred: true },
    evidence: {
      schema: 'cdt-stage5-journey/v1', journeyId: `S5-METRIC-FULFILLMENT@${testInfo.project.name}`,
      actions: ['open-declared-url', 'open-released-changes', 'select-25.12', 'select-25.11', 'select-25.08', 'open-metric-drawer'],
      releases: captures.map((row) => row.release), metricCount: METRIC_IDS.length,
      liveAcceptanceClaim: captureMode() === 'live', realInstanceAcceptance: false,
    },
  })
})

test('S5-COMPARISON-POPULATIONS', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await openManager(page, targetUrl)
  const comparison = await captureComparisonSurface(page)
  expect(comparison.eligibleMembers.length).toBeGreaterThan(0)
  await page.screenshot({ path: testInfo.outputPath('comparisons.png'), fullPage: true })
  const assets = await captureServedAssets(page, targetUrl)
  await attachStage5Capture(page, testInfo, {
    identity: identityOf(assets), assets, metricsApi: comparison.manager, comparisonApi: comparison,
    evidence: {
      schema: 'cdt-stage5-journey/v1', journeyId: `S5-COMPARISON-POPULATIONS@${testInfo.project.name}`,
      actions: ['open-declared-url', 'open-comparisons', 'open-eligible-n11', 'switch-surface', 'open-ineligible-n00'],
      eligibility: comparison.eligibility, liveAcceptanceClaim: captureMode() === 'live',
      realInstanceAcceptance: false,
    },
  })
})

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../../../lib/json-io.mjs'
import { simultaneousRiskBounds } from '../../../../lib/analytics/uncertainty.mjs'
import { buildAcquisitionReceipt } from '../../../../lib/evidence/acquisitionReceipt.mjs'
import { managerProjectionPath } from '../../../../lib/projection/write.mjs'
import { publishReleaseBundle } from '../../../../lib/refresh/releaseBundle.mjs'
import { buildReleaseBundleCandidate } from '../../../../lib/runtime/ingestBundle.mjs'
import { GOLDEN_CUTOFF_AT, finding, freezeFindings } from '../../../analytics/fixtures/families.mjs'
import { AS_OF, WINDOW_DAYS, freezeCensus, outcomeCensus } from '../../../analytics/fixtures/cohorts.mjs'

export const RELEASES = Object.freeze(['25.12', '25.11', '25.08'])
const PREFIX = Object.freeze({ '25.12': 'T12', '25.11': 'T11', '25.08': 'T08' })
const LONG = `missing-source ${'instrumentation-gap '.repeat(12)}bounded-next`

export function coverageMembers(prefix) {
  return {
    A: [`${prefix}-A1`, `${prefix}-A2`],
    G: [`${prefix}-G1`],
    U: [`${prefix}-U1`],
  }
}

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

const dossier = (familyId, surface, kind, tag, eligibility) => {
  const bounds = simultaneousRiskBounds({ n11: 1, n10: 1, n01: 0, n00: 2 }, { familywiseAlpha: 0.05, armCount: 2 })
  return {
    familyId, hypothesisId: 'missing-contract-validation', claimKind: 'association', nEligible: 4,
    comparison: {
      cells: cells(tag), demonstrationKind: kind, surface,
      exclusions: [{ id: `${tag}-immature`, reason: 'immature' }, { id: `${tag}-unknown`, reason: 'unresolved' }],
      eligibility, uncertainty: { ...bounds, eligibility },
    },
  }
}

const sourcesFor = (snapshotId, release, prefix) => {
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
      receipts: [
        captured,
        receipt({ sourceKind: 'execution-source', sourceLocator: { kind: 'execution-source', key: 'exec-missing' }, status: 'not-found-in-scope', reason: 'no-results-in-complete-scope', pageCount: 1, itemCount: 0, requestCount: 1, contentDigests: [], resultingFields: ['coverage'], query: { method: 'searchExecutions', release } }),
        receipt({ sourceKind: 'feature-pr-inventory', sourceLocator: { kind: 'feature-pr-inventory', key: release }, status: 'not-attempted', reason: 'adapter-unavailable', pageCount: 0, itemCount: 0, requestCount: 0, serverHasMore: null, query: null, nextAction: 'supply-feature-inventory', contentDigests: [], resultingFields: [], scope: { caseKeys: ['BCIN-9446'], sourceKeys: ['SRC-1000'], complete: false, missingDimensions: ['feature-pr-inventory'] } }),
      ],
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

function decorate(candidate, release, prefix) {
  const analytics = candidate.artifacts['analytics.json']
  const metrics = analytics.metrics.map((metric) => (
    metric.metricId === 'change-revalidation-completeness'
      ? { ...metric, reason: LONG, readiness: { ...metric.readiness, nextAction: 'supply-coverage-adapter' } }
      : metric
  ))
  const investigation = {
    ...(analytics.investigation ?? {}),
    dossiers: [
      dossier('hermetic-eligible', 'Library-Report', 'hermetic-demonstration', `${prefix}-H`, { status: 'eligible', reason: null }),
      dossier('release-incompatible', 'Library-Dossier', 'release-evidence', `${prefix}-R`, { status: 'not-evaluable', reason: 'inference-not-eligible' }),
    ],
  }
  return { ...candidate, artifacts: { ...candidate.artifacts, 'analytics.json': { ...analytics, metrics, investigation } } }
}

function withCoverage(candidate, prefix) {
  const analytics = candidate.artifacts['analytics.json']
  const members = coverageMembers(prefix)
  const denominator = [...members.A, ...members.G, ...members.U]
  const metrics = analytics.metrics.map((metric) => (
    metric.metricId !== 'behavioral-plan-coverage' ? metric : {
      ...metric,
      status: 'computed',
      eligibility: 'eligible',
      value: members.A.length / denominator.length,
      reason: null,
      numerator: { ids: [...members.A], count: members.A.length },
      denominator: { ids: denominator, count: denominator.length },
      missingness: { ids: [...members.U], count: members.U.length, reason: 'unknown-cells' },
    }
  ))
  return { ...candidate, artifacts: { ...candidate.artifacts, 'analytics.json': { ...analytics, metrics } } }
}

export async function seedMetricsFixture({ snapshotRoot, snapshotId }) {
  for (const release of RELEASES) {
    const prefix = PREFIX[release]
    const candidate = withCoverage(decorate(buildReleaseBundleCandidate({
      snapshotId, release, config: { reportBuildScope: 'Library' }, lineage: [], introductions: [],
      sources: sourcesFor(snapshotId, release, prefix),
      prs: {
        acquisition: { status: 'complete', receipts: [{ source: 'jira-release-search', query: 'feature', pageCount: 1, itemCount: 1, status: 'complete' }, { source: 'github-pr-search', query: `${prefix}@mstr-kiai`, pageCount: 1, itemCount: 1, status: 'complete' }] },
        features: [{ key: `${prefix}-FEAT`, storyKeys: [], prs: [{ owner: 'mstr-kiai', repo: 'web-dossier', number: 42, loc: 12 }] }],
        evidenceReceipts: [{ pr: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 }, capture: { status: 'captured', additions: 12, deletions: 0 }, completeness: { status: 'complete' }, revisions: { status: 'complete' }, role: { role: 'candidate' }, predecessor: { status: 'available' } }],
      },
    }), release, prefix), prefix)
    await publishReleaseBundle({ snapshotRoot, release, ...candidate })
    await mkdir(join(snapshotRoot, 'cohorts', release), { recursive: true })
    await writeJsonAtomic(join(snapshotRoot, 'cohorts', release, 'features.json'), candidate.artifacts['features.json'])
  }
  const path = managerProjectionPath(snapshotRoot)
  const projection = await readJson(path, null)
  await writeJsonAtomic(path, { ...projection, featureRelease: '25.12' })
}

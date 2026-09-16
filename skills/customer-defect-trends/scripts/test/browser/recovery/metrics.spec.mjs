import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import { expect as baseExpect, test } from '@playwright/test'
import { METRIC_IDS } from '../../../lib/analytics/schema.mjs'
import { simultaneousRiskBounds } from '../../../lib/analytics/uncertainty.mjs'
import { buildAcquisitionReceipt } from '../../../lib/evidence/acquisitionReceipt.mjs'
import { managerProjectionPath } from '../../../lib/projection/write.mjs'
import { publishReleaseBundle } from '../../../lib/refresh/releaseBundle.mjs'
import { buildReleaseBundleCandidate } from '../../../lib/runtime/ingestBundle.mjs'
import { GOLDEN_CUTOFF_AT, finding, freezeFindings } from '../../analytics/fixtures/families.mjs'
import { AS_OF, WINDOW_DAYS, freezeCensus, outcomeCensus } from '../../analytics/fixtures/cohorts.mjs'
import { startPersistedServer } from './persisted-server.mjs'

const expect = baseExpect.configure({ timeout: 8_000 })
const RELEASES = Object.freeze(['25.12', '25.11', '25.08'])
const PREFIX = Object.freeze({ '25.12': 'T12', '25.11': 'T11', '25.08': 'T08' })
const LONG = `missing-source ${'instrumentation-gap '.repeat(12)}bounded-next`
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const json = (page, path) => page.evaluate(async (url) => {
  const response = await fetch(url)
  return { status: response.status, body: await response.json() }
}, path)

let harness
let outputRoot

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

const decorate = (candidate, release, prefix) => {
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

const publishSeed = async (snapshotRoot, snapshotId) => {
  for (const release of RELEASES) {
    const prefix = PREFIX[release]
    const candidate = decorate(buildReleaseBundleCandidate({
      snapshotId, release, config: { reportBuildScope: 'Library' }, lineage: [], introductions: [],
      sources: sourcesFor(snapshotId, release, prefix),
      prs: {
        acquisition: { status: 'complete', receipts: [{ source: 'jira-release-search', query: 'feature', pageCount: 1, itemCount: 1, status: 'complete' }, { source: 'github-pr-search', query: `${prefix}@mstr-kiai`, pageCount: 1, itemCount: 1, status: 'complete' }] },
        features: [{ key: `${prefix}-FEAT`, storyKeys: [], prs: [{ owner: 'mstr-kiai', repo: 'web-dossier', number: 42, loc: 12 }] }],
        evidenceReceipts: [{ pr: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 }, capture: { status: 'captured', additions: 12, deletions: 0 }, completeness: { status: 'complete' }, revisions: { status: 'complete' }, role: { role: 'candidate' }, predecessor: { status: 'available' } }],
      },
    }), release, prefix)
    await publishReleaseBundle({ snapshotRoot, release, ...candidate })
    await mkdir(join(snapshotRoot, 'cohorts', release), { recursive: true })
    await writeJsonAtomic(join(snapshotRoot, 'cohorts', release, 'features.json'), candidate.artifacts['features.json'])
  }
  const path = managerProjectionPath(snapshotRoot)
  const projection = await readJson(path, null)
  await writeJsonAtomic(path, { ...projection, featureRelease: '25.12' })
}

const openChanges = async (page) => {
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await expect(page.locator('[data-metrics]')).toBeVisible()
  await expect(page.locator('[data-feature-release="25.12"]')).toBeVisible()
}

const selectRelease = async (page, release) => {
  await page.locator(`[data-feature-release="${release}"]`).evaluate((node) => node.click())
  await expect(page.locator(`[data-feature-release="${release}"]`)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-metrics] button[data-metric-id]')).toHaveCount(24)
}

test.beforeAll(async () => {
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-s54-'))
  harness = await startPersistedServer({ outputRoot })
  await publishSeed(harness.paths.snapshotRoot, harness.identity.snapshotId)
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test('renders-all-24-metric-dispositions', async ({ page }) => {
  test.setTimeout(90_000)
  await openChanges(page)
  for (const release of RELEASES) {
    await selectRelease(page, release)
    await expect(page.locator('[data-metrics] button[data-metric-id]')).toHaveCount(24)
    const ids = await page.locator('[data-metrics] button[data-metric-id]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-metric-id')))
    expect([...new Set(ids)].sort()).toEqual([...METRIC_IDS].sort())
    await expect(page.locator('[data-metric-id="customer-first-discovery-share"]')).toBeVisible()
    await expect(page.locator('[data-metrics] [data-acquisition-status]').first()).toBeVisible()
    await expect(page.locator('[data-metric-id="delivered-code-churn"]')).toContainText('Eligible delivered')
    await expect(page.locator('[data-metric-id="delivered-code-churn"]')).not.toHaveText(/PR sum|Feature-linked PR/i)
  }
})

test('drawer-members-reconcile-to-persisted-bundle', async ({ page }) => {
  test.setTimeout(90_000)
  await openChanges(page)
  await selectRelease(page, '25.12')
  const manager = await json(page, '/api/manager?release=25.12')
  const query = `release=25.12&bundleVersion=${manager.body.bundleVersion}`
  await page.locator('button[data-metric-id="test-customer-defect-ratio"]').click()
  await expect(page.locator('[data-members]')).toBeVisible()
  const detail = await json(page, `/api/metrics/test-customer-defect-ratio?${query}`)
  const shown = (await page.locator('[data-numerator] [data-member-id]').allTextContents()).sort()
  const expected = [...detail.body.membership.numeratorIds].sort()
  expect(shown).toEqual(expected)
  expect(shown).toHaveLength(21)
  expect(sha256(shown.join('\n'))).toBe(sha256(expected.join('\n')))
  await page.locator('[data-drawer-close]').click()
  await page.locator('button[data-metric-id="change-revalidation-completeness"]').click()
  await expect(page.locator('[data-members]')).toBeVisible()
  const withheld = await json(page, `/api/metrics/change-revalidation-completeness?${query}`)
  expect(await page.locator('[data-numerator] [data-member-id]').allTextContents().then((ids) => [...ids].sort()))
    .toEqual([...(withheld.body.membership.numeratorIds ?? [])].sort())
})

test('release-switch-invalidates-old-metric-detail', async ({ page }) => {
  test.setTimeout(90_000)
  const pending = []
  await page.route('**/api/metrics/*', async (route) => {
    if (new URL(route.request().url()).pathname.includes('/cell')) return route.continue()
    await new Promise((resolve) => pending.push({ release: new URL(route.request().url()).searchParams.get('release'), resume: resolve }))
    await route.continue()
  })
  await openChanges(page)
  await selectRelease(page, '25.12')
  await page.locator('button[data-metric-id="test-customer-defect-ratio"]').click()
  await expect.poll(() => pending.length).toBe(1)
  await selectRelease(page, '25.11')
  await selectRelease(page, '25.08')
  await page.locator('button[data-metric-id="test-customer-defect-ratio"]').click()
  await expect.poll(() => pending.length).toBe(2)
  pending[0].resume()
  await page.waitForTimeout(50)
  pending[1].resume()
  await expect(page.locator('[data-members]')).toBeVisible()
  await expect(page.locator('[data-members]')).toHaveAttribute('data-members-release', '25.08')
  const ids = await page.locator('[data-numerator] [data-member-id]').allTextContents()
  expect(ids.length).toBeGreaterThan(0)
  expect(ids.every((id) => id.startsWith('T08-'))).toBe(true)
  await expect(page.locator('[data-feature-release="25.08"]')).toHaveAttribute('aria-pressed', 'true')
})

test('mobile-metric-reasons-remain-readable', async ({ page }) => {
  test.setTimeout(90_000)
  await openChanges(page)
  await expect(page.locator('[data-metric-id="change-revalidation-completeness"]')).toBeVisible()
  await expect(page.locator('[data-metrics]')).toContainText('missing-source')
  await page.locator('button[data-metric-id="change-revalidation-completeness"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-drawer-close]')).toBeFocused()
  await expect(page.locator('[data-members] dd[data-next-action="supply-coverage-adapter"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-drawer][data-open="true"]')).toHaveCount(0)
  await expect(page.locator('button[data-metric-id="change-revalidation-completeness"]')).toBeFocused()
  const overflow = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth <= innerWidth + 1,
    body: document.body.scrollWidth <= innerWidth + 1,
  }))
  expect(overflow.doc).toBe(true)
  expect(overflow.body).toBe(true)
})

test('comparison-members-and-uncertainty-reconcile-with-selected-scope', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  await expect(page.locator('[data-comparisons]')).toBeVisible()
  await expect(page.locator('[data-comparison-kind="hermetic-demonstration"]')).toBeVisible()
  await expect(page.locator('[data-comparison-kind="hermetic-demonstration"]')).toContainText('not actual release evidence')
  await expect(page.locator('[data-endpoint-kind="unbounded"]')).toBeVisible()
  await expect(page.locator('[data-comparison-uncertainty]')).toContainText('0.05')
  await page.locator('[data-comparison-id="hermetic-eligible"] [data-comparison-cell="n11"]').click()
  await expect(page.locator('[data-member-id="T12-H-n11"]')).toBeVisible()
  await page.locator('button[data-comparison-surface="Library-Dossier"]').evaluate((node) => node.click())
  await expect(page.locator('[data-drawer][data-open="true"]')).toHaveCount(0)
  await expect(page.locator('[data-comparison-kind="release-evidence"]')).toBeVisible()
  await expect(page.locator('[data-eligibility-status="not-evaluable"]')).toContainText('inference-not-eligible')
  await page.locator('[data-comparison-id="release-incompatible"] [data-comparison-cell="n00"]').click()
  const shown = await page.locator('[data-numerator] [data-member-id]').allTextContents()
  expect(shown.sort()).toEqual(['T12-R-n00a', 'T12-R-n00b'])
  await expect(page.locator('[data-member-id="T12-H-n11"]')).toHaveCount(0)
})

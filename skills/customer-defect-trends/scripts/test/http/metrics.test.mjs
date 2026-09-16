import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { analyticsMetricsPath } from '../../lib/analytics/paths.mjs'
import { METRIC_DEFINITION_VERSION } from '../../lib/analytics/schema.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../../lib/analytics/summarize.mjs'
import { writeAnalyticsSnapshot } from '../../lib/analytics/write.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { buildAcquisitionReceipt } from '../../lib/evidence/acquisitionReceipt.mjs'
import { exportTestPlanning } from '../../lib/export/testPlanning.mjs'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { managerProjectionPath } from '../../lib/projection/write.mjs'
import { createMetricsHandlers, dispatchMetricsRead } from '../../lib/http/metrics.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { readCurrent, writeCurrent } from '../../lib/refresh/pointer.mjs'
import { publishReleaseBundle, readReleaseBundle } from '../../lib/refresh/releaseBundle.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { buildReleaseBundleCandidate } from '../../lib/runtime/ingestBundle.mjs'
import { GOLDEN_CUTOFF_AT, finding, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import {
  AS_OF,
  WINDOW_DAYS,
  freezeCensus,
  outcomeCensus,
} from '../analytics/fixtures/cohorts.mjs'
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

const goldenAnalytics = () => computeAnalytics({
  findings: freezeFindings(goldenFamilies()),
  census: freezeCensus(outcomeCensus()),
  snapshotId: SNAPSHOT,
  cutoffAt: GOLDEN_CUTOFF_AT,
  asOf: AS_OF,
  windowDays: WINDOW_DAYS,
  sourceDigests: { findings: 'abc' },
  matrixCells: [{ changeId: 'chg-1', cellId: 'cell-1', planned: true, executed: true, covered: true }],
})

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('GET /api/metrics same-snapshot pin', () => {
  it('returns release-pinned metric definition, units, exact members, and acquisition reason', async () => {
    const metric = {
      metricId: 'change-spread', definitionVersion: 'customer-defect-trends-metric/v1',
      unit: 'typed-counts', acquisitionReason: 'fixture-release-receipt',
      numerator: { ids: ['pr-20507'], count: 1 }, denominator: { ids: ['pr-20507'], count: 1 },
    }
    const handlers = createMetricsHandlers({
      current: { snapshotId: SNAPSHOT },
      readMetric: async (_metricId, release) => release === '25.12' ? { metric, membership: null } : null,
    })
    await expect(handlers.detail('change-spread', '25.12', 'bundle-25.12')).resolves.toMatchObject({
      snapshotId: SNAPSHOT, definitionVersion: 'customer-defect-trends-metric/v1', unit: 'typed-counts',
      acquisitionReason: 'fixture-release-receipt',
      membership: { numeratorIds: ['pr-20507'], denominatorIds: ['pr-20507'] },
    })
  })

  it('uses the requested release bundle and exposes not-collected without fallback', async () => {
    const seen = []
    const handlers = createMetricsHandlers({
      current: { snapshotId: SNAPSHOT },
      readMetrics: async (release) => {
        seen.push(release ?? null)
        return release === '25.11'
          ? { metrics: [{ metricId: 'released-change-volume', value: 11 }], availability: 'full-inventory' }
          : { availability: 'not-collected' }
      },
    })
    const selected = await dispatchMetricsRead(handlers, {
      method: 'GET', url: '/api/metrics?release=25.11',
    })
    const absent = await dispatchMetricsRead(handlers, {
      method: 'GET', url: '/api/metrics?release=25.08',
    })
    expect(seen).toEqual(['25.11', '25.08'])
    expect(selected).toMatchObject({ featureRelease: '25.11', availability: 'full-inventory' })
    expect(selected.metrics).toHaveLength(1)
    expect(absent).toMatchObject({ featureRelease: '25.08', availability: 'not-collected', metrics: [] })
  })

  it('does not promote missing release availability metadata to full-inventory', async () => {
    const handlers = createMetricsHandlers({
      current: { snapshotId: SNAPSHOT },
      readMetrics: async () => ({ metrics: [{ metricId: 'released-change-volume', value: 11 }] }),
    })
    await expect(dispatchMetricsRead(handlers, {
      method: 'GET', url: '/api/metrics?release=25.11',
    })).resolves.toMatchObject({ featureRelease: '25.11', availability: 'failed' })
  })

  it('withholds unsupported legacy outcome metrics without changing the source object', async () => {
    const legacy = {
      metrics: [{
        metricId: 'customer-defect-burden-per-100-changes', status: 'computed', value: 50,
        definitionVersion: 'customer-defect-trends-metric/v1',
        numerator: { count: 1 }, denominator: { count: 2 },
      }],
    }
    const handlers = createMetricsHandlers({ current: { snapshotId: SNAPSHOT }, readMetrics: async () => legacy })
    const response = await dispatchMetricsRead(handlers, { method: 'GET', url: '/api/metrics' })
    expect(response.metrics).toContainEqual(expect.objectContaining({
      metricId: 'customer-defect-burden-per-100-changes', status: 'withheld', value: null,
      reason: 'legacy-certification-metadata-missing', eligibility: 'not-evaluable',
    }))
    expect(legacy.metrics[0]).toMatchObject({ status: 'computed', value: 50 })
  })

  it('uses one CURRENT read for both bundle read and response pin', async () => {
    let reads = 0
    let seen = null
    const handlers = createMetricsHandlers({
      readCurrent: async () => ({ snapshotId: `snap-${++reads}` }),
      readMetrics: async (_release, current) => {
        seen = current.snapshotId
        return { metrics: [] }
      },
    })

    const response = await dispatchMetricsRead(handlers, { method: 'GET', url: '/api/metrics' })
    expect(reads).toBe(1)
    expect(seen).toBe('snap-1')
    expect(response.snapshotId).toBe('snap-1')
  })

  it('requires the manager-selected bundle version for release drilldowns', async () => {
    const seen = []
    const handlers = createMetricsHandlers({
      current: { snapshotId: SNAPSHOT },
      readMetric: async (_metricId, release, bundleVersion) => {
        seen.push({ release, bundleVersion })
        return bundleVersion === 'bundle-a' ? { metric: { metricId: 'change-spread' } } : null
      },
    })

    await expect(dispatchMetricsRead(handlers, {
      method: 'GET', url: '/api/metrics/change-spread?release=25.11&bundleVersion=bundle-a',
    })).resolves.toMatchObject({ metricId: 'change-spread' })
    await expect(dispatchMetricsRead(handlers, {
      method: 'GET', url: '/api/metrics/change-spread?release=25.11',
    })).resolves.toEqual({ error: 'stale_release_selection' })
    expect(seen).toEqual([{ release: '25.11', bundleVersion: 'bundle-a' }])
  })

  it('pins snapshotId, matches drilldown counts, 404s metric_missing, and leaks no customer index fields', async () => {
    const analytics = goldenAnalytics()
    const ratio = analytics.metrics.find((metric) => metric.metricId === 'test-customer-defect-ratio')
    const membership = analytics.memberships['test-customer-defect-ratio']
    const cell = analytics.matrix.cells[0]
    const { base } = await listen({
      current: { snapshotId: SNAPSHOT, reviewRevision: 4 },
      readMetrics: async () => analytics,
      readMetric: async (metricId) => {
        const metric = analytics.metrics.find((row) => row.metricId === metricId)
        if (!metric) return null
        return { metric, membership: analytics.memberships[metricId] ?? null }
      },
      readMatrixCell: async (metricId, cellId) => {
        if (!analytics.metrics.some((row) => row.metricId === metricId)) return null
        return analytics.matrix.cells.find((row) => row.cellId === cellId) ?? null
      },
      readProjection: async () => ({ schemaVersion: 'unused' }),
      readCustomerIndex: async () => ({
        entries: [{ key: 'BCFR-T001', customers: ['Acme Fixture Co'], hasServiceNowCase: true }],
      }),
    })
    const list = await json(base, '/api/metrics')
    expect(list.response.status).toBe(200)
    expect(list.body.snapshotId).toBe(SNAPSHOT)
    expect(list.body.reviewRevision).toBe(4)
    expect(list.body.metrics).toEqual(summarizeMetrics(analytics.metrics))
    expect(list.body.overlap).toEqual(summarizeOverlapForExport(analytics.overlap))
    expect(list.text).not.toMatch(LEAKAGE)
    const detail = await json(base, '/api/metrics/test-customer-defect-ratio')
    expect(detail.response.status).toBe(200)
    expect(detail.body.snapshotId).toBe(SNAPSHOT)
    expect(detail.body.metricId).toBe('test-customer-defect-ratio')
    expect(detail.body.numerator.count).toBe(membership.numeratorIds.length)
    expect(detail.body.membership.numeratorIds).toEqual(membership.numeratorIds)
    expect(ratio.numerator.count).toBe(detail.body.membership.numeratorIds.length)
    expect(detail.text).not.toMatch(LEAKAGE)
    const missing = await json(base, '/api/metrics/not-a-metric')
    expect(missing.response.status).toBe(404)
    expect(missing.body).toEqual({ error: 'metric_missing' })
    const matrixCell = await json(base, `/api/metrics/change-revalidation-completeness/cell?cellId=${cell.cellId}`)
    expect(matrixCell.response.status).toBe(200)
    expect(matrixCell.body.snapshotId).toBe(SNAPSHOT)
    expect(matrixCell.body.cellId).toBe(cell.cellId)
    const missingCell = await json(base, '/api/metrics/change-revalidation-completeness/cell?cellId=missing')
    expect(missingCell.response.status).toBe(404)
    expect(missingCell.body).toEqual({ error: 'cell_missing' })
  })

  it('GET /api/metrics after runRefresh pins CURRENT snapshotId and matches export counts with no leakage', async () => {
    const outputRoot = tempRoot(dirs)
    const published = await runRefresh(baseRefresh(outputRoot, {
      analyticsInput: {
        findings: freezeFindings(goldenFamilies()),
        census: freezeCensus(outcomeCensus()),
        cutoffAt: GOLDEN_CUTOFF_AT,
        asOf: AS_OF,
        windowDays: WINDOW_DAYS,
        sourceDigests: { findings: 'abc' },
      },
    }))
    const current = await readCurrent(outputRoot)
    expect(current.snapshotId).toBe(published.snapshotId)
    const snapshotRoot = snapshotDir(outputRoot, current.snapshotId)
    const metricsFile = JSON.parse(readFileSync(analyticsMetricsPath(snapshotRoot), 'utf8'))
    expect(metricsFile.every((metric) => metric.snapshotId === current.snapshotId)).toBe(true)
    const { base } = await listen(createTrendsHttpOptions({ outputRoot }))
    const list = await json(base, '/api/metrics')
    expect(list.response.status).toBe(200)
    expect(list.body.snapshotId).toBe(current.snapshotId)
    expect(list.body.reviewRevision).toBe(current.reviewRevision)
    const ratio = list.body.metrics.find((row) => row.metricId === 'test-customer-defect-ratio')
    expect(ratio.value).toBe(4)
    expect(ratio.numeratorCount).toBe(20)
    const exported = exportTestPlanning([], {
      snapshotId: current.snapshotId,
      reviewRevision: current.reviewRevision,
    }, {
      metrics: list.body.metrics,
      overlap: list.body.overlap,
    })
    expect(exported.snapshotId).toBe(list.body.snapshotId)
    expect(exported.analytics.metrics).toEqual(list.body.metrics)
    expect(exported.analytics.overlap).toEqual(list.body.overlap)
    expect(list.text).not.toMatch(LEAKAGE)
    expect(JSON.stringify(exported)).not.toMatch(LEAKAGE)
    const detail = await json(base, '/api/metrics/test-customer-defect-ratio')
    expect(detail.body.snapshotId).toBe(current.snapshotId)
    expect(detail.body.numerator.count).toBe(detail.body.membership.numeratorIds.length)
    expect(detail.text).not.toMatch(LEAKAGE)
  })

  it('sanitizes legacy snapshot bytes at the default manager and metrics endpoints without rewriting them', async () => {
    const outputRoot = tempRoot(dirs)
    const published = await runRefresh(baseRefresh(outputRoot, {
      analyticsInput: {
        findings: freezeFindings(goldenFamilies()), census: freezeCensus(outcomeCensus()),
        cutoffAt: GOLDEN_CUTOFF_AT, asOf: AS_OF, windowDays: WINDOW_DAYS,
      },
    }))
    const root = snapshotDir(outputRoot, published.snapshotId)
    const metricsPath = analyticsMetricsPath(root)
    const projectionPath = managerProjectionPath(root)
    const legacyMetrics = [{
      metricId: 'customer-defect-burden-per-100-changes', status: 'computed', value: 50,
      definitionVersion: 'customer-defect-trends-metric/v1',
      numerator: { count: 1 }, denominator: { count: 2 },
    }]
    const legacyProjection = {
      strip: { population: 0 },
      analytics: { metrics: [{
        metricId: 'direct-rework', status: 'computed', value: 0,
        definitionVersion: 'customer-defect-trends-metric/v1',
        numeratorCount: 0, denominatorCount: null,
      }] },
    }
    writeFileSync(metricsPath, `${JSON.stringify(legacyMetrics)}\n`)
    writeFileSync(projectionPath, `${JSON.stringify(legacyProjection)}\n`)
    const storedMetrics = readFileSync(metricsPath, 'utf8')
    const storedProjection = readFileSync(projectionPath, 'utf8')
    const { base } = await listen(createTrendsHttpOptions({ outputRoot }))
    const metrics = await json(base, '/api/metrics')
    const manager = await json(base, '/api/manager')
    expect(metrics.body.metrics).toContainEqual(expect.objectContaining({
      metricId: 'customer-defect-burden-per-100-changes', status: 'withheld', value: null,
      reason: 'legacy-certification-metadata-missing',
    }))
    expect(manager.body.analytics.metrics).toContainEqual(expect.objectContaining({
      metricId: 'direct-rework', status: 'withheld', value: null,
      reason: 'legacy-certification-metadata-missing',
    }))
    expect(readFileSync(metricsPath, 'utf8')).toBe(storedMetrics)
    expect(readFileSync(projectionPath, 'utf8')).toBe(storedProjection)
  })

  it('withholds every affected v1 live-shaped metric while leaving v2 certification intact', async () => {
    const outputRoot = tempRoot(dirs)
    const published = await runRefresh(baseRefresh(outputRoot, {
      analyticsInput: { findings: freezeFindings(goldenFamilies()), census: freezeCensus(outcomeCensus()) },
    }))
    const root = snapshotDir(outputRoot, published.snapshotId)
    const ids = [
      'changes-with-observed-escapes', 'observed-escape-share',
      'known-before-release-escape-share', 'customer-defect-burden-per-100-changes',
      'direct-rework', 'time-to-first-observed-customer-escape',
    ]
    const v1Metric = (metricId) => ({
      metricId, definitionVersion: 'customer-defect-trends-metric/v1', status: 'computed', value: 50,
      eligibility: 'eligible', missingness: { ids: [], count: 0, reason: null },
      numerator: { count: 1 }, denominator: { count: 2 },
    })
    const v2Metric = {
      ...v1Metric('customer-defect-burden-per-100-changes'),
      definitionVersion: 'customer-defect-trends-metric/v2', value: 100,
    }
    const v3Metric = {
      ...v1Metric('direct-rework'),
      definitionVersion: METRIC_DEFINITION_VERSION, value: 25,
    }
    const legacyMetrics = [...ids.map(v1Metric), v2Metric, v3Metric]
    const legacyProjection = {
      strip: { population: 0 },
      analytics: { metrics: [...ids.map(v1Metric), v2Metric, v3Metric] },
    }
    writeFileSync(analyticsMetricsPath(root), `${JSON.stringify(legacyMetrics)}\n`)
    writeFileSync(managerProjectionPath(root), `${JSON.stringify(legacyProjection)}\n`)
    const { base } = await listen(createTrendsHttpOptions({ outputRoot }))
    const metrics = await json(base, '/api/metrics')
    const manager = await json(base, '/api/manager')
    for (const body of [metrics.body, manager.body]) {
      const rows = body.analytics?.metrics ?? body.metrics
      const legacyRows = rows.filter((row) => (
        ids.includes(row.metricId) && row.definitionVersion === 'customer-defect-trends-metric/v1'
      ))
      expect(legacyRows).toHaveLength(ids.length)
      expect(legacyRows.every((row) => (
        row.status === 'withheld'
        && row.value == null
        && row.reason === 'legacy-certification-metadata-missing'
      ))).toBe(true)
      expect(rows).toContainEqual(expect.objectContaining({
        metricId: 'customer-defect-burden-per-100-changes', definitionVersion: 'customer-defect-trends-metric/v2',
        status: 'computed', value: 100,
      }))
      expect(rows).toContainEqual(expect.objectContaining({
        metricId: 'direct-rework', definitionVersion: METRIC_DEFINITION_VERSION,
        status: 'computed', value: 25,
      }))
    }
  })

  it('pinned metric detail and manager summary retain identical readiness scope and member hashes', async () => {
    const outputRoot = tempRoot(dirs)
    const snapshotId = 'snap-s5-3-pin'
    const root = snapshotDir(outputRoot, snapshotId)
    const packedFindings = (prefix) => freezeFindings([
      ...Array.from({ length: 21 }, (_, index) => finding({
        id: `${prefix}-${String(index + 1).padStart(2, '0')}`,
        channel: 'test',
      })),
      finding({ id: `${prefix}-C01`, channel: 'customer' }),
    ])
    const captured = buildAcquisitionReceipt({
      sourceKind: 'github-pr',
      sourceLocator: { kind: 'github-pr', key: 'github-pr:mstr-kiai/web-dossier#42' },
      scope: { caseKeys: ['BCIN-9446'], sourceKeys: ['SRC-1000'], complete: true, missingDimensions: [] },
      query: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 },
      status: 'captured', reason: null, pageCount: 1, itemCount: 1, serverHasMore: false,
      truncated: false, continuation: null, nextAction: null, requestCount: 1,
      startedAt: '2026-09-14T00:00:00.000Z', finishedAt: '2026-09-14T00:00:01.000Z',
      contentDigests: [{
        representation: 'canonical-provider-json/v1', contentDigest: 'ab'.repeat(32),
        byteLength: 24, wireBytesDigest: null, sanitizedDerivativeDigest: null,
      }],
      resultingFields: ['candidatePrLinks'],
    })
    const publishPacked = async (release, prefix) => {
      const candidate = buildReleaseBundleCandidate({
        snapshotId, release, config: { reportBuildScope: 'Library' }, lineage: [], introductions: [],
        prs: {
          acquisition: {
            status: 'complete',
            receipts: [
              { source: 'jira-release-search', query: 'feature', pageCount: 1, itemCount: 1, status: 'complete' },
              { source: 'github-pr-search', query: `${prefix}@mstr-kiai`, pageCount: 1, itemCount: 1, status: 'complete' },
            ],
          },
          features: [{
            key: `${prefix}-FEAT`, storyKeys: [],
            prs: [{ owner: 'mstr-kiai', repo: 'web-dossier', number: 42, loc: 12 }],
          }],
          evidenceReceipts: [{
            pr: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 },
            capture: { status: 'captured', additions: 12, deletions: 0 },
            completeness: { status: 'complete' }, revisions: { status: 'complete' },
            role: { role: 'candidate' }, predecessor: { status: 'available' },
          }],
        },
        sources: {
          input: {
            findings: packedFindings(prefix), census: freezeCensus(outcomeCensus()),
            snapshotId, cutoffAt: GOLDEN_CUTOFF_AT, asOf: AS_OF, windowDays: WINDOW_DAYS,
            sourceDigests: { findings: prefix },
          },
          policy: {
            populationPolicy: 'released-change-census',
            productScope: { product: 'Library', component: 'dossier', artifact: { id: release, digest: 'aa'.repeat(32) } },
            surfacePolicy: { kind: 'explicit-membership' }, surfaceMemberships: [],
            window: { days: WINDOW_DAYS, asOf: AS_OF, timeAnchor: 'artifact-delivery' },
          },
          captures: {
            receipts: [captured],
            prCaptures: [{
              sourceId: 'github-pr:mstr-kiai/web-dossier#42', sourceKind: 'github-pr',
              digest: 'ab'.repeat(32), receiptIds: [captured.receiptId], complete: true,
              body: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 },
            }],
            features: [{ key: `${prefix}-FEAT` }],
          },
        },
      })
      await publishReleaseBundle({ snapshotRoot: root, release, ...candidate })
      return readReleaseBundle(root, release)
    }
    await writeCurrent(outputRoot, { snapshotId, reviewRevision: 3 })
    await writeJsonAtomic(join(root, 'refresh-manifest.json'), {
      snapshotId, reviewRevision: 3, digest: `digest-${snapshotId}`, refreshStatus: 'published',
      assessmentIntegrated: true, assessmentStatus: 'complete', fullRefreshComplete: true,
    })
    await writeJsonAtomic(managerProjectionPath(root), {
      featureRelease: '25.12', snapshotId, reviewRevision: 3, strip: { population: 1 },
      analytics: { metrics: [] }, features: { release: '25.12', rows: [], releases: ['25.12', '25.11'] },
    })
    const currentBundle = await publishPacked('25.12', 'T12')
    await publishPacked('25.11', 'T11')
    const { base } = await listen(createTrendsHttpOptions({ outputRoot }))
    const metricId = 'test-customer-defect-ratio'
    const query = `release=25.12&bundleVersion=${currentBundle.version}`
    const manager = await json(base, `/api/manager?${query}`)
    const detail = await json(base, `/api/metrics/${metricId}?${query}`)
    const summary = manager.body.analytics.metrics.find((row) => row.metricId === metricId)
    expect(detail.response.status).toBe(200)
    expect(summary.status).toBe(detail.body.status)
    expect(summary.readiness).toEqual(detail.body.readiness)
    expect(summary.scopeDigest).toBe(detail.body.scopeDigest)
    expect(summary.sourceIds).toEqual(detail.body.sourceIds)
    expect(detail.body.membership.numeratorIds).toHaveLength(21)
    expect(digestOf([...detail.body.membership.numeratorIds].sort())).toBe(detail.body.numerator.membershipDigest)
    expect(summary.numeratorDigest).toBe(detail.body.numerator.membershipDigest)
    expect(detail.body.membership.numeratorIds.every((id) => id.startsWith('T12-'))).toBe(true)
    const stale = await json(base, `/api/metrics/${metricId}?release=25.12&bundleVersion=missing&context=${encodeURIComponent(JSON.stringify({
      ...manager.body.context, bundleVersion: 'missing',
    }))}`)
    expect(stale.response.status).toBe(409)
    expect(stale.body.error).toBe('stale_context')
  })
})

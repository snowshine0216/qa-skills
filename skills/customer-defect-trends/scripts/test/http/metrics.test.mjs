import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync, rmSync } from 'node:fs'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { analyticsMetricsPath } from '../../lib/analytics/paths.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../../lib/analytics/summarize.mjs'
import { writeAnalyticsSnapshot } from '../../lib/analytics/write.mjs'
import { exportTestPlanning } from '../../lib/export/testPlanning.mjs'
import { createTrendsHttpOptions } from '../../lib/http/serve.mjs'
import { createTrendsServer } from '../../lib/http/server.mjs'
import { runRefresh } from '../../lib/refresh/coordinator.mjs'
import { readCurrent } from '../../lib/refresh/pointer.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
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
})

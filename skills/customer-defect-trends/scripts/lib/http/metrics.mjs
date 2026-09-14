import { partitionFamilies } from '../analytics/families.mjs'
import { summarizeOverlap } from '../analytics/ratios.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../analytics/summarize.mjs'
import { readAnalyticsSnapshot } from '../analytics/write.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import { readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { sanitizeAnalyticsBundle, sanitizeLegacyMetrics } from '../analytics/compatibility.mjs'
import { currentFrom, withPin } from './pin.mjs'

const LIST = '/api/metrics'
const DETAIL = /^\/api\/metrics\/([^/]+)$/
const CELL = /^\/api\/metrics\/([^/]+)\/cell$/

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

const overlapOf = (bundle) => {
  if (bundle?.overlap) return summarizeOverlapForExport(bundle.overlap)
  if (Array.isArray(bundle?.families)) {
    return summarizeOverlapForExport(summarizeOverlap(partitionFamilies(bundle.families)))
  }
  return summarizeOverlapForExport(null)
}

const metricsOf = (bundle) => {
  if (Array.isArray(bundle?.metrics)) return sanitizeLegacyMetrics(bundle.metrics)
  if (Array.isArray(bundle)) return sanitizeLegacyMetrics(bundle)
  return []
}

const releaseAvailability = (bundle) => (
  typeof bundle?.availability === 'string' ? bundle.availability : 'failed'
)

const membershipOf = (metric, membership) => ({
  numeratorIds: [...(membership?.numeratorIds ?? metric.numerator?.ids ?? [])],
  denominatorIds: [...(membership?.denominatorIds ?? metric.denominator?.ids ?? [])],
})

export function createPublishedAnalyticsReaders({ outputRoot } = {}) {
  const load = async (release, pinnedCurrent, bundleVersion) => {
    const current = pinnedCurrent ?? (outputRoot ? await readCurrent(outputRoot) : null)
    if (!outputRoot || !current?.snapshotId) {
      return { metrics: null, families: null, matrix: null, memberships: {}, census: null }
    }
    if (release) {
      const bundle = await readReleaseBundle(
        snapshotDir(outputRoot, current.snapshotId),
        release,
        bundleVersion,
      )
      if (bundle.availability !== 'full-inventory') return { availability: bundle.availability }
      return sanitizeAnalyticsBundle({
        ...(bundle.artifacts['analytics.json'] ?? {}),
        availability: bundle.availability,
      })
    }
    return sanitizeAnalyticsBundle(await readAnalyticsSnapshot(snapshotDir(outputRoot, current.snapshotId)))
  }
  return {
    readMetrics: load,
    readMetric: async (metricId, release, bundleVersion, current) => {
      const bundle = await load(release, current, bundleVersion)
      if (release && bundle?.availability && bundle.availability !== 'full-inventory') {
        return { unavailable: true }
      }
      const metric = metricsOf(bundle).find((row) => row.metricId === metricId)
      if (!metric) return null
      return { metric, membership: bundle.memberships?.[metricId] ?? null }
    },
    readMatrixCell: async (metricId, cellId, release, bundleVersion, current) => {
      const bundle = await load(release, current, bundleVersion)
      if (release && bundle?.availability && bundle.availability !== 'full-inventory') return null
      if (!metricsOf(bundle).some((row) => row.metricId === metricId)) return null
      return (bundle.matrix?.cells ?? []).find((row) => row.cellId === cellId) ?? null
    },
  }
}

export function createMetricsHandlers(options = {}) {
  const pin = (payload, current) => withPin(payload, current)
  const readMetrics = options.readMetrics ?? (async () => null)
  const readMetric = options.readMetric ?? (async () => null)
  const readMatrixCell = options.readMatrixCell ?? (async () => null)
  return Object.freeze({
    list: async (release) => {
      const current = await currentFrom(options)
      const bundle = await readMetrics(release, current) ?? {}
      return pin({
        ...(release ? { featureRelease: release, availability: releaseAvailability(bundle) } : {}),
        metrics: summarizeMetrics(metricsOf(bundle)),
        overlap: overlapOf(bundle),
      }, current)
    },
    detail: async (metricId, release, bundleVersion) => {
      if (release && !bundleVersion) return { error: 'stale_release_selection' }
      const current = await currentFrom(options)
      const loaded = await readMetric(metricId, release, bundleVersion, current)
      if (loaded?.unavailable) return { error: 'stale_release_selection' }
      if (loaded == null) return { error: 'metric_missing' }
      const metric = loaded.metric ?? loaded
      return pin({ ...metric, membership: membershipOf(metric, loaded.membership) }, current)
    },
    cell: async (metricId, cellId, release, bundleVersion) => {
      if (!cellId) return { error: 'cell_missing' }
      if (release && !bundleVersion) return { error: 'stale_release_selection' }
      const current = await currentFrom(options)
      const cell = await readMatrixCell(metricId, cellId, release, bundleVersion, current)
      if (cell == null) return { error: 'cell_missing' }
      return pin(cell, current)
    },
  })
}

export async function dispatchMetricsRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  const release = url.searchParams.get('release') ?? undefined
  const bundleVersion = url.searchParams.get('bundleVersion') ?? undefined
  if (url.pathname === LIST) return handlers.list(release)
  const cell = url.pathname.match(CELL)
  if (cell) return handlers.cell(decodeURIComponent(cell[1]), url.searchParams.get('cellId'), release, bundleVersion)
  const detail = url.pathname.match(DETAIL)
  if (detail) return handlers.detail(decodeURIComponent(detail[1]), release, bundleVersion)
  return null
}

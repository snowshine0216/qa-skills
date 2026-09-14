import { join } from 'node:path'
import { partitionFamilies } from '../analytics/families.mjs'
import { summarizeOverlap } from '../analytics/ratios.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../analytics/summarize.mjs'
import { readAnalyticsSnapshot } from '../analytics/write.mjs'
import { readableMetrics } from '../analytics/releaseReadiness.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import { readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { sanitizeAnalyticsBundle, sanitizeLegacyMetrics } from '../analytics/compatibility.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { managerProjectionPath } from '../projection/write.mjs'
import { currentFrom, withPin } from './pin.mjs'
import {
  buildReleaseContext,
  isRetainedPublication,
  parseReleaseRequest,
  resolvePinnedReleaseContext,
} from './releaseContext.mjs'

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

const emptyAnalytics = () => ({ metrics: null, families: null, matrix: null, memberships: {}, census: null })

const releaseSelection = async ({ outputRoot, current, release, version, retained = false }) => {
  if (!outputRoot || !current?.snapshotId || !release) return null
  const root = snapshotDir(outputRoot, current.snapshotId)
  const [bundle, projection, manifest] = await Promise.all([
    readReleaseBundle(root, release, version),
    readJson(managerProjectionPath(root), null),
    readJson(join(root, 'refresh-manifest.json'), null),
  ])
  if (retained && !isRetainedPublication(manifest, current.snapshotId)) return null
  const pin = retained ? { snapshotId: current.snapshotId, reviewRevision: manifest.reviewRevision } : current
  return { bundle, context: buildReleaseContext({ current: pin, projection, bundle }) }
}

const releaseAnalytics = async ({ outputRoot, current, release, bundleVersion, requestedContext }) => {
  const loadCurrent = () => releaseSelection({ outputRoot, current, release })
  const loadPinned = (expected) => {
    if (!expected.snapshotId || !expected.featureRelease || !expected.bundleVersion) return null
    return releaseSelection({
      outputRoot,
      current: { snapshotId: expected.snapshotId },
      release: expected.featureRelease,
      version: expected.bundleVersion,
      retained: true,
    })
  }
  const selected = requestedContext
    ? await resolvePinnedReleaseContext({ requested: requestedContext, loadPinned, loadCurrent })
    : await releaseSelection({ outputRoot, current, release, version: bundleVersion })
  if (selected?.error || selected == null) return selected ?? { availability: 'not-collected' }
  const { bundle } = selected
  if (!readableMetrics(bundle)) {
    return { availability: bundle.availability, unavailable: true, context: selected.context }
  }
  return sanitizeAnalyticsBundle({
    ...(bundle.artifacts['analytics.json'] ?? {}),
    availability: bundle.availability,
    bundleVersion: bundle.version,
    context: selected.context,
  })
}

const globalAnalytics = async (outputRoot, current) => {
  const root = snapshotDir(outputRoot, current.snapshotId)
  const projection = await readJson(managerProjectionPath(root), null)
  const release = projection?.featureRelease ?? projection?.features?.release
  if (release) return releaseAnalytics({ outputRoot, current, release })
  return sanitizeAnalyticsBundle({
    ...await readAnalyticsSnapshot(root),
    context: buildReleaseContext({ current, projection }),
  })
}

export function createPublishedAnalyticsReaders({ outputRoot } = {}) {
  const load = async (release, pinnedCurrent, bundleVersion, requestedContext) => {
    const current = pinnedCurrent ?? (outputRoot ? await readCurrent(outputRoot) : null)
    if (!outputRoot) return { ...emptyAnalytics(), context: buildReleaseContext() }
    if (requestedContext && release) {
      return releaseAnalytics({ outputRoot, current, release, bundleVersion, requestedContext })
    }
    if (!current?.snapshotId) {
      return { ...emptyAnalytics(), context: buildReleaseContext() }
    }
    if (requestedContext && !release) {
      const actual = await globalAnalytics(outputRoot, current)
      return { error: 'stale_context', expected: requestedContext, actual: actual.context ?? null }
    }
    if (release) return releaseAnalytics({ outputRoot, current, release, bundleVersion })
    return globalAnalytics(outputRoot, current)
  }
  return {
    readMetrics: load,
    readMetric: async (metricId, release, bundleVersion, current, context) => {
      const bundle = await load(release, current, bundleVersion, context)
      if (bundle?.error) return bundle
      if (bundle?.unavailable) return { unavailable: true, context: bundle.context }
      const metric = metricsOf(bundle).find((row) => row.metricId === metricId)
      if (!metric) return null
      return { metric, membership: bundle.memberships?.[metricId] ?? null, context: bundle.context }
    },
    readMatrixCell: async (metricId, cellId, release, bundleVersion, current, context) => {
      const bundle = await load(release, current, bundleVersion, context)
      if (bundle?.error) return bundle
      if (bundle?.unavailable) return { unavailable: true, context: bundle.context }
      if (!metricsOf(bundle).some((row) => row.metricId === metricId)) return null
      const cell = (bundle.matrix?.cells ?? []).find((row) => row.cellId === cellId) ?? null
      return cell ? { cell, context: bundle.context } : null
    },
  }
}

export function createMetricsHandlers(options = {}) {
  const readMetrics = options.readMetrics ?? (async () => null)
  const readMetric = options.readMetric ?? (async () => null)
  const readMatrixCell = options.readMatrixCell ?? (async () => null)
  return Object.freeze({
    list: async (release, bundleVersion, context) => {
      const current = await currentFrom(options)
      const bundle = await readMetrics(release, current, bundleVersion, context) ?? {}
      if (bundle.error) return bundle
      return withPin({
        ...(release ? { featureRelease: release, availability: releaseAvailability(bundle) } : {}),
        metrics: summarizeMetrics(metricsOf(bundle)),
        overlap: overlapOf(bundle),
      }, current, bundle.context)
    },
    detail: async (metricId, release, bundleVersion, context) => {
      if (release && !bundleVersion && !context) return { error: 'stale_release_selection' }
      const current = await currentFrom(options)
      const loaded = await readMetric(metricId, release, bundleVersion, current, context)
      if (loaded?.error) return loaded
      if (loaded?.unavailable) return { error: 'stale_release_selection' }
      if (loaded == null) return { error: 'metric_missing' }
      const metric = loaded.metric ?? loaded
      return withPin({ ...metric, membership: membershipOf(metric, loaded.membership) }, current, loaded.context)
    },
    cell: async (metricId, cellId, release, bundleVersion, context) => {
      if (!cellId) return { error: 'cell_missing' }
      if (release && !bundleVersion && !context) return { error: 'stale_release_selection' }
      const current = await currentFrom(options)
      const loaded = await readMatrixCell(metricId, cellId, release, bundleVersion, current, context)
      if (loaded?.error) return loaded
      if (loaded?.unavailable) return { error: 'stale_release_selection' }
      if (loaded == null) return { error: 'cell_missing' }
      return withPin(loaded.cell ?? loaded, current, loaded.context)
    },
  })
}

export async function dispatchMetricsRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  const selection = parseReleaseRequest(url)
  if (selection.error) return selection
  const { release, bundleVersion, context } = selection
  if (url.pathname === LIST) return handlers.list(release, bundleVersion, context)
  const cell = url.pathname.match(CELL)
  if (cell) return handlers.cell(decodeURIComponent(cell[1]), url.searchParams.get('cellId'), release, bundleVersion, context)
  const detail = url.pathname.match(DETAIL)
  if (detail) return handlers.detail(decodeURIComponent(detail[1]), release, bundleVersion, context)
  return null
}

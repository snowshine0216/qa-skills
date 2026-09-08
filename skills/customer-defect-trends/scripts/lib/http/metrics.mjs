import { partitionFamilies } from '../analytics/families.mjs'
import { summarizeOverlap } from '../analytics/ratios.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../analytics/summarize.mjs'
import { readAnalyticsSnapshot } from '../analytics/write.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { snapshotDir } from '../refresh/store.mjs'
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
  if (Array.isArray(bundle?.metrics)) return bundle.metrics
  if (Array.isArray(bundle)) return bundle
  return []
}

const membershipOf = (metric, membership) => ({
  numeratorIds: [...(membership?.numeratorIds ?? metric.numerator?.ids ?? [])],
  denominatorIds: [...(membership?.denominatorIds ?? metric.denominator?.ids ?? [])],
})

export function createPublishedAnalyticsReaders({ outputRoot } = {}) {
  const load = async () => {
    const current = outputRoot ? await readCurrent(outputRoot) : null
    if (!outputRoot || !current?.snapshotId) {
      return { metrics: null, families: null, matrix: null, memberships: {}, census: null }
    }
    return readAnalyticsSnapshot(snapshotDir(outputRoot, current.snapshotId))
  }
  return {
    readMetrics: load,
    readMetric: async (metricId) => {
      const bundle = await load()
      const metric = (bundle.metrics ?? []).find((row) => row.metricId === metricId)
      if (!metric) return null
      return { metric, membership: bundle.memberships?.[metricId] ?? null }
    },
    readMatrixCell: async (metricId, cellId) => {
      const bundle = await load()
      if (!(bundle.metrics ?? []).some((row) => row.metricId === metricId)) return null
      return (bundle.matrix?.cells ?? []).find((row) => row.cellId === cellId) ?? null
    },
  }
}

export function createMetricsHandlers(options = {}) {
  const pin = async (payload) => withPin(payload, await currentFrom(options))
  const readMetrics = options.readMetrics ?? (async () => null)
  const readMetric = options.readMetric ?? (async () => null)
  const readMatrixCell = options.readMatrixCell ?? (async () => null)
  return Object.freeze({
    list: async () => {
      const bundle = await readMetrics() ?? {}
      return pin({
        metrics: summarizeMetrics(metricsOf(bundle)),
        overlap: overlapOf(bundle),
      })
    },
    detail: async (metricId) => {
      const loaded = await readMetric(metricId)
      if (loaded == null) return { error: 'metric_missing' }
      const metric = loaded.metric ?? loaded
      return pin({ ...metric, membership: membershipOf(metric, loaded.membership) })
    },
    cell: async (metricId, cellId) => {
      if (!cellId) return { error: 'cell_missing' }
      const cell = await readMatrixCell(metricId, cellId)
      if (cell == null) return { error: 'cell_missing' }
      return pin(cell)
    },
  })
}

export async function dispatchMetricsRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  if (url.pathname === LIST) return handlers.list()
  const cell = url.pathname.match(CELL)
  if (cell) return handlers.cell(decodeURIComponent(cell[1]), url.searchParams.get('cellId'))
  const detail = url.pathname.match(DETAIL)
  if (detail) return handlers.detail(decodeURIComponent(detail[1]))
  return null
}

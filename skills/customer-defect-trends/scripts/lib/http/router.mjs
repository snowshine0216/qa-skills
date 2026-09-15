import { createCaseHandlers, dispatchCaseRead } from './cases.mjs'
import { createInvestigationHandlers, dispatchInvestigationRead } from './investigation.mjs'
import { createMetricsHandlers, dispatchMetricsRead } from './metrics.mjs'
import { createOriginHandlers, dispatchOriginRead } from './origins.mjs'
import { createOverlayReadHandlers, dispatchOverlayRead } from './overlayReads.mjs'
import { createPreventionHandlers, dispatchPreventionRead } from './prevention.mjs'
import { createReadHandlers } from './reads.mjs'
import { parseReleaseRequest } from './releaseContext.mjs'
import { writeError, writeJson } from './security.mjs'
import { serveStatic } from './static.mjs'
import { createTestMatrixHandlers, dispatchTestMatrixRead } from './testMatrix.mjs'
import { createOverlayWriteHandlers, dispatchDraftHalt, dispatchOverlayWrite } from './writes.mjs'

const ISSUE = /^\/api\/issue\/([^/]+)$/

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

const splitOf = (params) => {
  const kind = params.get('split')
  const side = params.get('side')
  if (!kind || side == null) return undefined
  return { kind, side: side === 'yes' }
}

function parseClick(params) {
  const kind = params.get('kind')
  if (!kind) return { error: 'invalid_query' }
  const split = splitOf(params)
  if (kind === 'strip') return { kind: 'strip' }
  if (kind === 'rank') {
    return { kind, overlay: params.get('overlay'), slug: params.get('slug'), split }
  }
  if (kind === 'volume' || kind === 'leadTime' || kind === 'regression' || kind === 'generated') {
    return { kind, defectRelease: params.get('defectRelease') ?? '', split }
  }
  if (kind === 'rca') {
    return {
      kind,
      rcaClass: params.get('rcaClass'),
      split: params.get('split') || undefined,
      side: params.get('side') || 'all',
    }
  }
  return { kind, split }
}

async function dispatchRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  if (url.pathname === '/api/manager') {
    const selection = parseReleaseRequest(url)
    if (selection.error) return selection
    return handlers.manager(selection.release, selection.bundleVersion, selection.context)
  }
  if (url.pathname === '/api/manager/bucket') {
    const click = parseClick(url.searchParams)
    if (click.error) return click
    return handlers.bucket(click)
  }
  const issue = url.pathname.match(ISSUE)
  if (issue) return handlers.issue(decodeURIComponent(issue[1]))
  return null
}

const errorStatus = (error) => {
  if (error === 'invalid_query') return 400
  if (error === 'stale_context' || error === 'stale_release_selection' || error === 'case_revision_unavailable') {
    return 409
  }
  if (error === 'origin_source_unavailable' || error === 'case_materialization_corrupt') return 503
  return 404
}

const jsonErrors = new Set([
  'stale_context', 'origin_source_unavailable', 'case_revision_unavailable', 'case_materialization_corrupt',
])

const writeResultError = (response, result) => {
  const status = errorStatus(result.error)
  if (jsonErrors.has(result.error)) return writeJson(response, status, result)
  return writeError(response, status, result.error)
}

export async function handleRequest(request, response, options) {
  const reads = createReadHandlers(options)
  const metrics = createMetricsHandlers(options)
  const origins = createOriginHandlers(options)
  const cases = createCaseHandlers(options)
  const investigation = createInvestigationHandlers(options)
  const prevention = createPreventionHandlers(options)
  const overlayReads = createOverlayReadHandlers(options)
  const overlayWrites = createOverlayWriteHandlers(options)
  try {
    const read = await dispatchRead(reads, request)
    if (read?.error) return writeResultError(response, read)
    if (read) return writeJson(response, 200, read)
    const metricsRead = await dispatchMetricsRead(metrics, request)
    if (metricsRead?.error) return writeResultError(response, metricsRead)
    if (metricsRead) return writeJson(response, 200, metricsRead)
    const originRead = await dispatchOriginRead(origins, request)
    if (originRead?.error) return writeResultError(response, originRead)
    if (originRead) return writeJson(response, 200, originRead)
    const caseRead = await dispatchCaseRead(cases, request)
    if (caseRead?.error) return writeResultError(response, caseRead)
    if (caseRead) return writeJson(response, 200, caseRead)
    const matrix = await dispatchTestMatrixRead(createTestMatrixHandlers(options), request)
    if (matrix?.error) return writeResultError(response, matrix)
    if (matrix) return writeJson(response, 200, matrix)
    const investigationRead = await dispatchInvestigationRead(investigation, request)
    if (investigationRead?.error) return writeError(response, 404, investigationRead.error)
    if (investigationRead) return writeJson(response, 200, investigationRead)
    const preventionRead = await dispatchPreventionRead(prevention, request)
    if (preventionRead?.error) return writeError(response, 404, preventionRead.error)
    if (preventionRead) return writeJson(response, 200, preventionRead)
    const overlayRead = await dispatchOverlayRead(overlayReads, request)
    if (overlayRead?.error) return writeError(response, 404, overlayRead.error)
    if (overlayRead) return writeJson(response, 200, overlayRead)
    if (dispatchDraftHalt(request)) return writeError(response, 404, 'not_found')
    const write = await dispatchOverlayWrite(overlayWrites, request)
    if (write?.error) return writeError(response, write.status, write.error)
    if (write) return writeJson(response, write.status, write.body)
    if (request.method === 'GET' && await serveStatic(parseUrl(request).pathname, response)) return
    return writeError(response, 404, 'not_found')
  } catch {
    return writeError(response, 500, 'internal_error')
  }
}

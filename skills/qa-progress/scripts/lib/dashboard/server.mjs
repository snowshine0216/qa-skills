import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { queryIndex } from './query.mjs'
import { verifiedBytes } from './source.mjs'
import { recordHttpResponse } from './record-http.mjs'
import { calendarHttpResponse } from './calendar/http.mjs'
import { openRecordStore } from './record-schema.mjs'
import { createSyncExecutor } from './sync/executor.mjs'
import { syncHttpResponse } from './sync/http.mjs'
import { evidenceSources, selectedEvidence } from './retained-evidence.mjs'
import { areaSetup } from './calendar/area-setup.mjs'
import { publicSource } from './calendar/public-sources.mjs'
import { traceHttpResponse } from './trace/http.mjs'
import { confirmationHttpResponse } from './confirmations/http.mjs'
import { confirmationQueue } from './queue/build.mjs'
const assets = { '/assets/quality/view.js': ['quality/view.js', 'text/javascript'], '/assets/quality/controls.js': ['quality/controls.js', 'text/javascript'], '/assets/quality/quality.css': ['quality/quality.css', 'text/css'], '/assets/feature-execution/view.js': ['feature-execution/view.js', 'text/javascript'], '/assets/feature-execution/feature.css': ['feature-execution/feature.css', 'text/css'], '/assets/rca/view.js': ['rca/view.js', 'text/javascript'], '/assets/rca/rca.css': ['rca/rca.css', 'text/css'], '/assets/script-outcomes/controls.js': ['script-outcomes/controls.js', 'text/javascript'],
  '/assets/script-outcomes/view.js': ['script-outcomes/view.js', 'text/javascript'],
  '/assets/pr-measures/view.js': ['pr-measures/view.js', 'text/javascript'], '/assets/rtt/view.js': ['rtt/view.js', 'text/javascript'],
  '/assets/rtt/rtt.css': ['rtt/rtt.css', 'text/css'], '/': ['index.html', 'text/html'], '/assets/dashboard.css': ['dashboard.css', 'text/css'],
  '/assets/dashboard.js': ['dashboard.js', 'text/javascript'], '/assets/startup.js': ['startup.js', 'text/javascript'], '/assets/render.js': ['render.js', 'text/javascript'],
  '/assets/record-view.js': ['record-view.js', 'text/javascript'], '/assets/record-ui.js': ['record-ui.js', 'text/javascript'],
  '/assets/overview.js': ['overview.js', 'text/javascript'],
  '/assets/calendar-state.js': ['calendar-state.js', 'text/javascript'],
  '/assets/calendar-json-display.js': ['calendar-json-display.js', 'text/javascript'],
  '/assets/calendar-sources.js': ['calendar-sources.js', 'text/javascript'],
  '/assets/layout/trend-chart.js': ['layout/trend-chart.js', 'text/javascript'],
  '/assets/layout/kpi.js': ['layout/kpi.js', 'text/javascript'],
  '/assets/layout/evidence-table.js': ['layout/evidence-table.js', 'text/javascript'],
  '/assets/layout/layout.css': ['layout/layout.css', 'text/css'],
  '/assets/range/model.js': ['range/model.js', 'text/javascript'],
  '/assets/range/grid.js': ['range/grid.js', 'text/javascript'],
  '/assets/range/popover.js': ['range/popover.js', 'text/javascript'],
  '/assets/range/controller.js': ['range/controller.js', 'text/javascript'],
  '/assets/range/drill.js': ['range/drill.js', 'text/javascript'],
  '/assets/range/range.css': ['range/range.css', 'text/css'],
  '/assets/trace/glossary.js': ['trace/glossary.js', 'text/javascript'],
  '/assets/trace/format.js': ['trace/format.js', 'text/javascript'],
  '/assets/trace/record-trace.js': ['trace/record-trace.js', 'text/javascript'],
  '/assets/trace/source-trace.js': ['trace/source-trace.js', 'text/javascript'],
  '/assets/trace/exclusion-filter.js': ['trace/exclusion-filter.js', 'text/javascript'],
  '/assets/trace/controller.js': ['trace/controller.js', 'text/javascript'],
  '/assets/trace/trace.css': ['trace/trace.css', 'text/css'],
  '/assets/queue/forms.js': ['queue/forms.js', 'text/javascript'],
  '/assets/queue/view.js': ['queue/view.js', 'text/javascript'],
  '/assets/queue/api.js': ['queue/api.js', 'text/javascript'],
  '/assets/queue/controller.js': ['queue/controller.js', 'text/javascript'],
  '/assets/queue/queue.css': ['queue/queue.css', 'text/css'],
  '/assets/calendar-view.js': ['calendar-view.js', 'text/javascript'],
  '/assets/setup-line.js': ['setup-line.js', 'text/javascript'],
  '/assets/targets.js': ['targets.js', 'text/javascript'],
  '/assets/targets/state.js': ['targets/state.js', 'text/javascript'],
  '/assets/targets/api.js': ['targets/api.js', 'text/javascript'],
  '/assets/targets/panel.js': ['targets/panel.js', 'text/javascript'], '/assets/targets/targets.css': ['targets/targets.css', 'text/css'],
  '/assets/sync/summary.js': ['sync/summary.js', 'text/javascript'],
  '/assets/sync/api.js': ['sync/api.js', 'text/javascript'],
  '/assets/sync/view.js': ['sync/view.js', 'text/javascript'],
  '/assets/sync/controller.js': ['sync/controller.js', 'text/javascript'],
  '/assets/sync/sync.css': ['sync/sync.css', 'text/css'] }
const headers = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'" }
function response(res, method, status, body, type = 'application/json') {
  res.writeHead(status, { ...headers, 'Content-Type': `${type}; charset=utf-8` })
  res.end(method === 'HEAD' ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
}
function evidence(url, options) {
  const source = selectedEvidence(url, options)
  if (!source) return { status: 404, body: { error: 'SOURCE_NOT_FOUND' } }
  const requestedPath = url.searchParams.get('sourcePath')
  const requestedSha256 = url.searchParams.get('sourceSha256')
  if ((requestedPath != null || requestedSha256 != null) &&
    (requestedPath !== source.path || requestedSha256 !== source.sha256)) {
    return { status: 404, body: { error: 'SOURCE_NOT_FOUND' } }
  }
  const reference = url.pathname === '/api/download' ? source.downloads?.[Number(url.searchParams.get('artifact'))] :
    url.searchParams.has('input') ? source.inputs?.[Number(url.searchParams.get('input'))] : source
  if (!reference) return { status: 404, body: { error: 'SOURCE_NOT_FOUND' } }
  try { return { status: 200, body: verifiedBytes(options.root, reference), type: reference.path.endsWith('.md') ? 'text/plain' : 'application/json' } }
  catch { return { status: 409, body: { error: 'SOURCE_INTEGRITY_FAILURE' } } }
}
function calendarAvailability(result, options) {
  if (result.status !== 200 || !Array.isArray(result.body?.sources)) return result
  let indexed = []
  try { indexed = evidenceSources(options) }
  catch {}
  const sources = result.body.sources.map(source => ({ ...source,
    evidenceAvailable: indexed.some(candidate => candidate.id === source.id &&
      candidate.path === source.path && candidate.sha256 === source.sha256),
  }))
  // Setup steps for providers this server cannot read, then (D3) one step per area with no installed source.
  const providers = options.syncExecutor?.unavailable() ?? []
  const setup = [...providers, ...areaSetup({ ...result.body, sources }, providers)]
  // M4: the confirmation queue is built from this same body, so its counts match what the page shows.
  const queue = confirmationQueue({ ...result.body, setup })
  // Setup reads the full envelopes; the response then drops the raw evidence bodies (M2).
  return { ...result, body: { ...result.body, sources: sources.map(publicSource), setup, queue } }
}
async function handle(req, res, options) {
  if (req.headers.host !== options.authority) return response(res, req.method, 403, { error: 'INVALID_HOST' })
  try {
    const url = new URL(req.url, 'http://127.0.0.1')
    const syncResult = await syncHttpResponse(req, url, options)
    if (syncResult) return response(res, req.method, syncResult.status, syncResult.body)
    const calendarResult = calendarHttpResponse(req, url, options)
    if (calendarResult) {
      const result = calendarAvailability(calendarResult, options)
      return response(res, req.method, result.status, result.body)
    }
    const confirmationResult = await confirmationHttpResponse(req, url, options)
    if (confirmationResult) return response(res, req.method, confirmationResult.status, confirmationResult.body)
    const traceResult = traceHttpResponse(req, url, options)
    if (traceResult) return response(res, req.method, traceResult.status, traceResult.body)
    const recordResult = await recordHttpResponse(req, url, options)
    if (recordResult) return response(res, req.method, recordResult.status, recordResult.body)
    if (!['GET', 'HEAD'].includes(req.method)) return response(res, req.method, 405, { error: 'READ_ONLY' })
    if (url.pathname === '/api/items') return response(res, req.method, 200,
      queryIndex({ ...options, ...Object.fromEntries(['period', 'date', 'stream', 'search'].filter(key => url.searchParams.has(key)).map(key => [key, url.searchParams.get(key)])) }))
    if (['/api/evidence', '/api/download'].includes(url.pathname)) {
      const result = evidence(url, options)
      return response(res, req.method, result.status, result.body, url.pathname === '/api/download' && result.status === 200 ? 'application/zip' : result.type ?? 'application/json')
    }
    const asset = assets[url.pathname]
    if (asset) return response(res, req.method, 200, readFileSync(new URL(`./assets/${asset[0]}`, import.meta.url)), asset[1])
    return response(res, req.method, 404, { error: 'NOT_FOUND' })
  } catch (error) {
    const clientError = error.code === 'ERR_INVALID_URL' ? 'INVALID_REQUEST' :
      error.message === 'INVALID_PERIOD' ? 'INVALID_PERIOD' : null
    response(res, req.method, clientError ? 400 : 503, { error: clientError ?? 'INDEX_UNAVAILABLE' })
  }
}
export async function startServer({ port = 8117, ...options }) {
  if (options.appDbPath) openRecordStore(options.appDbPath).close()
  const context = { ...options, authority: null }
  if (options.appDbPath) context.syncExecutor = createSyncExecutor(options)
  const server = createServer((req, res) => { void handle(req, res, context) })
  server.once('close', () => context.syncExecutor?.close())
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  const actualPort = server.address().port
  context.authority = `127.0.0.1:${actualPort}`
  return { server, url: `http://${context.authority}` }
}

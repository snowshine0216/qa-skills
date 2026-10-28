import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { queryIndex } from './query.mjs'
import { verifiedBytes } from './source.mjs'
import { recordHttpResponse } from './record-http.mjs'
import { calendarHttpResponse } from './calendar/http.mjs'
const assets = { '/': ['index.html', 'text/html'], '/assets/dashboard.css': ['dashboard.css', 'text/css'],
  '/assets/dashboard.js': ['dashboard.js', 'text/javascript'], '/assets/render.js': ['render.js', 'text/javascript'],
  '/assets/record-view.js': ['record-view.js', 'text/javascript'], '/assets/record-ui.js': ['record-ui.js', 'text/javascript'],
  '/assets/overview.js': ['overview.js', 'text/javascript'],
  '/assets/calendar-state.js': ['calendar-state.js', 'text/javascript'],
  '/assets/calendar-view.js': ['calendar-view.js', 'text/javascript'] }
const headers = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'" }
function response(res, method, status, body, type = 'application/json') {
  res.writeHead(status, { ...headers, 'Content-Type': `${type}; charset=utf-8` })
  res.end(method === 'HEAD' ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
}
function evidence(url, options) {
  const source = queryIndex(options).sources.find(item => item.id === url.searchParams.get('id'))
  if (!source) return { status: 404, body: { error: 'SOURCE_NOT_FOUND' } }
  const reference = url.pathname === '/api/download' ? source.downloads?.[Number(url.searchParams.get('artifact'))] :
    url.searchParams.has('input') ? source.inputs?.[Number(url.searchParams.get('input'))] : source
  if (!reference) return { status: 404, body: { error: 'SOURCE_NOT_FOUND' } }
  try { return { status: 200, body: verifiedBytes(options.root, reference), type: reference.path.endsWith('.md') ? 'text/plain' : 'application/json' } }
  catch { return { status: 409, body: { error: 'SOURCE_INTEGRITY_FAILURE' } } }
}
async function handle(req, res, options) {
  if (req.headers.host !== options.authority) return response(res, req.method, 403, { error: 'INVALID_HOST' })
  try {
    const url = new URL(req.url, 'http://127.0.0.1')
    const calendarResult = calendarHttpResponse(req, url, options)
    if (calendarResult) return response(res, req.method, calendarResult.status, calendarResult.body)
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
  const context = { ...options, authority: null }
  const server = createServer((req, res) => { void handle(req, res, context) })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  const actualPort = server.address().port
  context.authority = `127.0.0.1:${actualPort}`
  return { server, url: `http://${context.authority}` }
}

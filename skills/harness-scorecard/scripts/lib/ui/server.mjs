// Loopback-only HTTP server: JSON API + static UI. I/O boundary.
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadLedger } from '../cli/statusCommand.mjs'
import { apiResponse } from './api.mjs'
import { answerToCorrections } from '../queue/answer.mjs'
import { appendCorrection } from '../ledger/correctionsFile.mjs'
import { appendJiraWrite, readJiraWrites } from '../ledger/jiraWritesFile.mjs'
import { labelKeys } from '../queue/labelWrite.mjs'
import { jiraWriteAllowed } from '../cli/paths.mjs'
import { createLabelWriter } from '../readers/jira/labelClient.mjs'
import { writeLabels } from './labelWrites.mjs'
import { readCodebook } from '../cli/codebookFile.mjs'
import { randomUUID } from 'node:crypto'

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost'])
const UI_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'ui')
const LIB_STATS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..', 'lib', 'stats')
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' }

const todayShanghai = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())

// Inline style attributes are used for bar widths, hence 'unsafe-inline' for styles only.
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(status, {
    'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'content-security-policy': CSP, 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
  })
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
}

// DNS-rebinding guard: only loopback Host headers for this port are served.
const loopbackHosts = (port) => new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`])
const loopbackOrigins = (port) => new Set([...loopbackHosts(port)].map((h) => `http://${h}`))

// Refresh changes state, so a cross-site page must not trigger it: the UI sends a custom header
// (which a plain form post cannot), and any Origin present must be this server's own.
const refreshAllowed = (req, port) =>
  req.headers['x-scorecard'] === '1' && (req.headers.origin === undefined || loopbackOrigins(port).has(req.headers.origin))

// Serves files under one base folder only; anything that resolves outside it is a 404.
const safeFile = (base, relative) => {
  const decoded = (() => { try { return decodeURIComponent(relative) } catch { return null } })()
  if (decoded === null) return null
  const target = resolve(base, `.${sep}${decoded}`)
  return target.startsWith(base + sep) && existsSync(target) && statSync(target).isFile() ? target : null
}

const staticPath = (pathname) => {
  if (pathname === '/' || pathname === '/index.html') return join(UI_DIR, 'index.html')
  if (pathname.startsWith('/lib/stats/')) return safeFile(LIB_STATS, pathname.slice('/lib/stats/'.length))
  return safeFile(UI_DIR, pathname.slice(1))
}

const MAX_BODY_BYTES = 16 * 1024
const readJson = (req) => new Promise((resolveBody) => {
  const chunks = []
  let size = 0
  req.on('data', (c) => { size += c.length; if (size <= MAX_BODY_BYTES) chunks.push(c) })
  req.on('end', () => { try { resolveBody(size > MAX_BODY_BYTES ? null : JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch { resolveBody(null) } })
})

const nowIso = () => new Date().toISOString()

// "Needs your input" answers: same guard as refresh; corrections derived server-side. The
// ai-missed label write follows the save; its keys come from the live queue, never the body,
// and a failed write never fails the answer (the queue offers Retry).
const handleAnswer = async (req, res, { paths, port, asOf, writeLabel, labelAllowed, loadCodebook }) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
  if (!refreshAllowed(req, port())) return send(res, 403, { error: 'FORBIDDEN_ANSWER' })
  const body = await readJson(req)
  if (!body) return send(res, 400, { error: 'INVALID_JSON' })
  const { rows } = loadLedger(paths)
  const result = answerToCorrections({
    rows, body, asOf: asOf(), jiraWrites: readJiraWrites(paths.jiraWrites), codebook: loadCodebook(), now: nowIso, newId: () => `c-${randomUUID()}`,
  })
  if (!result.ok) return send(res, result.status, { error: result.error })
  result.corrections.forEach((c) => appendCorrection(paths.corrections, c))
  const keys = labelKeys({ rows, corrections: result.corrections, items: result.items, answer: body.answer })
  const records = await writeLabels({ keys, allowed: labelAllowed, write: writeLabel, now: nowIso })
  records.forEach((r) => appendJiraWrite(paths.jiraWrites, r))
  return send(res, 200, { written: result.corrections.length, labels: records.map(({ key, ok, code }) => ({ key, ok, code })) })
}

// The queue route reads ledger.jiraWrites for the label retry cards; every route gets the codebook.
const ledgerWithWrites = (paths, loadCodebook) => ({ ...loadLedger(paths), jiraWrites: readJiraWrites(paths.jiraWrites), codebook: loadCodebook() })

const handleApi = async (req, res, url, { paths, asOf, collect, port, writeLabel, labelAllowed, loadCodebook }) => {
  if (url.pathname === '/api/refresh') {
    if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
    if (!refreshAllowed(req, port())) return send(res, 403, { error: 'FORBIDDEN_REFRESH' })
    const result = await collect()
    return send(res, result.error === 'COLLECT_RUNNING' ? 409 : result.exitCode === 0 ? 200 : 500, result)
  }
  if (url.pathname === '/api/corrections') return handleAnswer(req, res, { paths, port, asOf, writeLabel, labelAllowed, loadCodebook })
  if (req.method !== 'GET') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
  const { status, body } = apiResponse(url.pathname, url.searchParams, ledgerWithWrites(paths, loadCodebook), asOf())
  return send(res, status, body)
}

const handler = (options) => async (req, res) => {
  try {
    if (!loopbackHosts(options.port()).has(req.headers.host ?? '')) return send(res, 403, { error: 'FORBIDDEN_HOST' })
    const url = new URL(req.url, 'http://127.0.0.1')
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url, options)
    const file = req.method === 'GET' ? staticPath(url.pathname) : null
    return file ? send(res, 200, readFileSync(file), TYPES[extname(file)] ?? 'application/octet-stream') : send(res, 404, { error: 'NOT_FOUND' })
  } catch (error) {
    process.stderr.write(`harness-scorecard server error: ${error.stack ?? error.message}\n`)
    return send(res, 500, { error: 'SERVER_ERROR' }) // no internal paths or messages to the client
  }
}

// writeLabel / labelAllowed: the Jira label write and the preview guard, injectable for tests.
// loadCodebook: the signed escape codebook from this repo (null until one is signed).
// The default guard refuses any root that isn't the primary checkout, so a temp root never writes.
export const startServer = ({
  paths, port = 8126, host = '127.0.0.1', asOf = todayShanghai, collect = async () => ({ exitCode: 1, error: 'NOT_CONFIGURED' }),
  writeLabel = createLabelWriter().write, labelAllowed = () => jiraWriteAllowed({ root: paths.root }), loadCodebook = () => readCodebook(),
}) =>
  new Promise((resolveStart, rejectStart) => {
    if (!LOOPBACK.has(host)) return rejectStart(new Error(`NON_LOOPBACK_HOST: ${host}`))
    const server = createServer(handler({ paths, asOf, collect, writeLabel, labelAllowed, loadCodebook, port: () => server.address().port }))
    server.once('error', rejectStart)
    server.listen(port, host, () => resolveStart({
      port: server.address().port,
      close: () => new Promise((done) => server.close(() => done())),
    }))
  })

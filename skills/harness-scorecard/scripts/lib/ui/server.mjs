// HTTP server: JSON API + static UI. I/O boundary. Loopback-only by default; `public: true` binds
// every interface for LAN read-only viewing (access.mjs decides who may read and who may write).
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadLedger } from '../cli/statusCommand.mjs'
import { apiResponse } from './api.mjs'
import { answerToCorrections } from '../queue/answer.mjs'
import { noteToCorrection } from '../queue/noteCorrection.mjs'
import { appendCorrection } from '../../../../../lib/scorecard-ledger/correctionsFile.mjs'
import { appendJiraWrite, readJiraWrites } from '../ledger/jiraWritesFile.mjs'
import { labelKeys } from '../queue/labelWrite.mjs'
import { jiraWriteAllowed } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { createLabelWriter } from '../readers/jira/labelClient.mjs'
import { writeLabels } from './labelWrites.mjs'
import { readCodebook } from '../cli/codebookFile.mjs'
import { checkEvidencePath, readEvidenceFile } from './evidenceFile.mjs'
import { bundleScope, evidenceBundle, evidenceTarget, isAreview } from './evidenceBundle.mjs'
import { areviewBundle, readAreviewCase } from './areviewEvidence.mjs'
import { listEvidence } from './evidenceListing.mjs'
import { listVerifyRuns, verifyBundle } from './verifyEvidence.mjs'
import { authorBundle, listAuthorRun } from './authorEvidence.mjs'
import { randomUUID } from 'node:crypto'
import { hostServed, isLocalViewer, viewOf, writeRefusal } from './access.mjs'
import { readJson, send } from './http.mjs'
import { loadDeliveryInputs } from '../readers/delivery/inputsRead.mjs'
import { createReleaseCheck } from '../readers/delivery/featureCheck.mjs'
import { handleDeliveryReleases, handleDeliverySync } from './deliveryReleases.mjs'
import { handleDeliverySample, randomSeed } from './deliverySample.mjs'
import { readRefreshProgress } from './refreshProgress.mjs'

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost'])
const UI_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'ui')
const LIB_STATS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..', 'lib', 'stats')
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' }

const todayShanghai = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())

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

const nowIso = () => new Date().toISOString()

// Evidence files (§4.7) come from output/qa-test-run/, qa-test-plan/, defect-verify/, qa-wdio-author/ and
// automation-review/ beside the ledger. The file CSP forbids scripts outright; CORP stops another site
// embedding them as images. An automation-review report.html (the only HTML) is sandboxed with no
// script and only its own data: images, and goes to this machine only (it shows the spec password).
const FILE_HEADERS = { 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'cross-origin-resource-policy': 'same-origin' }
const REPORT_HEADERS = { ...FILE_HEADERS, 'content-security-policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; sandbox" }
const handleEvidenceFile = async (req, res, url, { paths, port }) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
  const given = url.searchParams.getAll('path') // URLSearchParams decodes exactly once
  if (given.length > 1) return send(res, 400, { error: 'MULTIPLE_PATHS' })
  const localOnly = checkEvidencePath(given[0] ?? '').localOnly === true
  if (localOnly && !isLocalViewer(viewOf(req), port())) return send(res, 403, { error: 'LOCAL_ONLY' })
  const file = await readEvidenceFile({ outputDir: dirname(paths.dir), relPath: given[0] ?? '' })
  if (file.status !== 200) return send(res, file.status, { error: file.code })
  return send(res, 200, file.body, file.contentType, localOnly ? REPORT_HEADERS : FILE_HEADERS)
}

// The evidence bundle of one defect, run finding, plan case, plan, authored PR, verify (defect-verify run folders) or automation-review call (its public case): ledger rows plus a listing of that
// feature's plan and run folders (and, for a plan case, its text). Paths in it are relative to
// output/, for the evidence-file route.
const handleEvidenceBundle = (req, res, url, paths) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
  const ids = url.searchParams.getAll('id')
  if (ids.length > 1) return send(res, 400, { error: 'MULTIPLE_IDS' })
  const { rows } = loadLedger(paths)
  const target = evidenceTarget(rows, ids[0] ?? '')
  if (!target.ok) return send(res, target.status, { error: target.code })
  const outputDir = dirname(paths.dir)
  if (target.row.lane === 'verify') return send(res, 200, verifyBundle(target.row, rows, listVerifyRuns({ outputDir, key: target.row.id.slice('verify:'.length) })))
  if (isAreview(target.row)) return send(res, 200, areviewBundle(target.row, readAreviewCase({ outputDir, row: target.row })))
  if (target.row.lane === 'author-pr') return send(res, 200, authorBundle(target.row, rows, listAuthorRun({ outputDir, key: target.row.facts.key, runId: target.row.facts.runId })))
  const { featureKey, planFolder, runFolders, caseId } = bundleScope(target.row, rows)
  const listing = listEvidence({ outputDir, featureKey, planFolder, runFolders, caseId })
  return send(res, 200, evidenceBundle(target.row, rows, listing))
}

// The owner's note on a unit (SPEC-unit-details §2.1): one corrections line with field note, after
// the same guard as an answer; it never writes a Jira label.
const saveNote = (res, { rows, body, paths }) => {
  const result = noteToCorrection({ rows, body, now: nowIso, newId: () => `n-${randomUUID()}` })
  if (!result.ok) return send(res, result.status, { error: result.error })
  appendCorrection(paths.corrections, result.correction)
  return send(res, 200, { written: 1, labels: [] })
}

// "Needs your input" answers: same guard as refresh; corrections derived server-side. The
// ai-missed label write follows the save; its keys come from the live queue, never the body,
// and a failed write never fails the answer (the queue offers Retry).
const handleAnswer = async (req, res, { paths, port, asOf, writeLabel, labelAllowed, loadCodebook }) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
  const refused = writeRefusal(req, port(), 'FORBIDDEN_ANSWER')
  if (refused) return send(res, refused.status, { error: refused.error })
  const body = await readJson(req)
  if (!body) return send(res, 400, { error: 'INVALID_JSON' })
  const { rows } = loadLedger(paths)
  if (body.note !== undefined) return saveNote(res, { rows, body, paths })
  const result = answerToCorrections({
    rows, body, asOf: asOf(), jiraWrites: readJiraWrites(paths.jiraWrites), codebook: loadCodebook(), now: nowIso, newId: () => `c-${randomUUID()}`,
    tracked: loadDeliveryInputs({ dataDir: paths.dir }).tracked,
  })
  if (!result.ok) return send(res, result.status, { error: result.error })
  result.corrections.forEach((c) => appendCorrection(paths.corrections, c))
  const keys = labelKeys({ rows, corrections: result.corrections, items: result.items, answer: body.answer })
  const records = await writeLabels({ keys, allowed: labelAllowed, write: writeLabel, now: nowIso })
  records.forEach((r) => appendJiraWrite(paths.jiraWrites, r))
  return send(res, 200, { written: result.corrections.length, labels: records.map(({ key, ok, code }) => ({ key, ok, code })) })
}

// The queue route reads ledger.jiraWrites for the label retry cards; every route gets the codebook and
// the tracked Feature delivery releases (config defaults replayed with delivery-releases.jsonl).
const ledgerWithWrites = (paths, loadCodebook) => ({
  ...loadLedger(paths), jiraWrites: readJiraWrites(paths.jiraWrites), codebook: loadCodebook(),
  deliveryReleases: loadDeliveryInputs({ dataDir: paths.dir }).tracked,
})

const handleApi = async (req, res, url, { paths, asOf, collect, port, writeLabel, labelAllowed, loadCodebook, isPublic, releaseCheck, deliverySync, newSeed }) => {
  if (url.pathname === '/api/access') return send(res, 200, { readOnly: !isLocalViewer(viewOf(req), port()), public: isPublic })
  // Read-only like every GET, so a LAN viewer of --public can watch a refresh too.
  if (url.pathname === '/api/refresh/progress') {
    return req.method === 'GET' ? send(res, 200, readRefreshProgress(paths.dir)) : send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
  }
  if (url.pathname === '/api/refresh') {
    if (req.method !== 'POST') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
    const refused = writeRefusal(req, port(), 'FORBIDDEN_REFRESH')
    if (refused) return send(res, refused.status, { error: refused.error })
    const result = await collect()
    return send(res, result.error === 'COLLECT_RUNNING' ? 409 : result.exitCode === 0 ? 200 : 500, result)
  }
  const releaseCtx = { paths, port: port(), releaseCheck, deliverySync, now: nowIso, newSeed }
  if (url.pathname === '/api/delivery/releases') return handleDeliveryReleases(req, res, releaseCtx)
  if (url.pathname === '/api/delivery/sync') return handleDeliverySync(req, res, releaseCtx)
  if (url.pathname === '/api/delivery/sample') return handleDeliverySample(req, res, releaseCtx)
  if (url.pathname === '/api/corrections') return handleAnswer(req, res, { paths, port, asOf, writeLabel, labelAllowed, loadCodebook })
  if (url.pathname === '/api/evidence-file') return handleEvidenceFile(req, res, url, { paths, port })
  if (url.pathname === '/api/evidence-bundle') return handleEvidenceBundle(req, res, url, paths)
  if (req.method !== 'GET') return send(res, 405, { error: 'METHOD_NOT_ALLOWED' })
  const { status, body } = apiResponse(url.pathname, url.searchParams, ledgerWithWrites(paths, loadCodebook), asOf())
  return send(res, status, body)
}

const handler = (options) => async (req, res) => {
  try {
    if (!hostServed(req.headers.host, options.port(), options.isPublic)) return send(res, 403, { error: 'FORBIDDEN_HOST' })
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
// releaseCheck / deliverySync: the Releases panel's Jira feature check and one-release collect.
// newSeed: the 32-bit seed of a "Check a sample" draw (random; injectable for tests).
// public: bind every interface (0.0.0.0) so the LAN can read; writes stay with this machine.
export const startServer = ({
  paths, port = 8126, host = '127.0.0.1', public: isPublic = false, asOf = todayShanghai, collect = async () => ({ exitCode: 1, error: 'NOT_CONFIGURED' }),
  writeLabel = createLabelWriter().write, labelAllowed = () => jiraWriteAllowed({ root: paths.root }), loadCodebook = () => readCodebook(),
  releaseCheck = createReleaseCheck(), deliverySync = async () => ({ exitCode: 1, error: 'NOT_CONFIGURED' }), newSeed = randomSeed,
}) =>
  new Promise((resolveStart, rejectStart) => {
    if (!isPublic && !LOOPBACK.has(host)) return rejectStart(new Error(`NON_LOOPBACK_HOST: ${host}`))
    const server = createServer(handler({ paths, asOf, collect, writeLabel, labelAllowed, loadCodebook, isPublic, releaseCheck, deliverySync, newSeed, port: () => server.address().port }))
    server.once('error', rejectStart)
    server.listen(port, isPublic ? '0.0.0.0' : host, () => resolveStart({
      port: server.address().port,
      close: () => new Promise((done) => server.close(() => done())),
    }))
  })

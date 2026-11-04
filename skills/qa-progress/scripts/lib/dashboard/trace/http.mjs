import { withRecordReadSnapshot } from '../record-read-snapshot.mjs'
import { attemptFromDb } from '../sync/read.mjs'
import { verifiedBytes } from '../source.mjs'
import { sourceTrace } from './source-trace.mjs'
import { rttRecordTrace } from './record-trace.mjs'
import { evidenceSources } from '../retained-evidence.mjs'

// M3 trace reads (GET only). The sealed bytes are re-verified against their recorded SHA-256 before use.
const SEALED = { 'jira-rtt/v1': receipt => receipt?.source, 'jira-issue-attribution/v1': receipt => receipt?.source,
  'jira-rca-candidates/v1': receipt => receipt?.snapshot }

function sealedEvidence(root, adapter, receipt) {
  const reference = SEALED[adapter]?.(receipt)
  if (!reference?.path || !reference?.sha256) return { state: 'none', evidence: null }
  try { return { state: 'verified', evidence: JSON.parse(verifiedBytes(root, reference).toString('utf8')) } }
  catch { return { state: 'unreadable', evidence: null } }
}

function sourceTraceResponse(url, options) {
  const attemptId = url.searchParams.get('attemptId'), sourceKey = url.searchParams.get('sourceKey')
  if (!attemptId || !sourceKey) return { status: 400, body: { error: 'INVALID_TRACE_REQUEST' } }
  if (!options.appDbPath) return { status: 404, body: { error: 'ATTEMPT_NOT_FOUND' } }
  const attempt = withRecordReadSnapshot(options.appDbPath, db => attemptFromDb(db, attemptId))
  if (!attempt) return { status: 404, body: { error: 'ATTEMPT_NOT_FOUND' } }
  const run = attempt.sources.find(item => item.sourceKey === sourceKey)
  if (!run) return { status: 404, body: { error: 'SOURCE_RUN_NOT_FOUND' } }
  const adapter = attempt.request.requestedSources?.find(item => item.sourceKey === sourceKey)?.adapter
  const sealed = sealedEvidence(options.root, adapter, run.receipt)
  return { status: 200, body: { ...sourceTrace({ attempt, run, evidence: sealed.evidence }), evidence: sealed.state } }
}

// The RTT source is looked up among retained evidence by ID (never by a client-supplied path), then re-verified.
function recordTraceResponse(url, options) {
  const eventId = url.searchParams.get('eventId'), sourceId = url.searchParams.get('sourceId')
  if (!eventId || !sourceId) return { status: 400, body: { error: 'INVALID_TRACE_REQUEST' } }
  const source = evidenceSources(options).find(item => item.id === sourceId && item.type === 'rtt-verification-evidence')
  if (!source) return { status: 404, body: { error: 'SOURCE_NOT_FOUND' } }
  const evidenceRef = { sourceId: source.id, path: source.path, sha256: source.sha256 }
  let evidence
  try { evidence = JSON.parse(verifiedBytes(options.root, source).toString('utf8')) }
  catch { return { status: 409, body: { error: 'SOURCE_INTEGRITY_FAILURE' } } }
  return { status: 200, body: rttRecordTrace({ evidence, eventId, evidenceRef }) }
}

const ROUTES = { '/api/source-trace': sourceTraceResponse, '/api/record-trace': recordTraceResponse }

export function traceHttpResponse(req, url, options) {
  const route = ROUTES[url.pathname]
  if (!route) return null
  if (!['GET', 'HEAD'].includes(req.method)) return { status: 405, body: { error: 'READ_ONLY' } }
  return route(url, options)
}

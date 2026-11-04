import { withRecordReadSnapshot } from '../record-read-snapshot.mjs'
import { attemptFromDb } from '../sync/read.mjs'
import { verifiedBytes } from '../source.mjs'
import { sourceTrace } from './source-trace.mjs'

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

export function traceHttpResponse(req, url, options) {
  if (url.pathname !== '/api/source-trace') return null
  if (!['GET', 'HEAD'].includes(req.method)) return { status: 405, body: { error: 'READ_ONLY' } }
  return sourceTraceResponse(url, options)
}

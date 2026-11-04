import { providerOf, queriesOf, siteOf } from './source-queries.mjs'
import { requestSummary } from '../sync/request-log.mjs'

// M3: everything needed to explain one source of one Sync attempt from the page alone (pure).
// Inputs: the attempt (its captured request), the source run (state and receipt) and the parsed sealed evidence
// the receipt names, or null when the read wrote none.

const sourceIdOf = (attempt, sourceKey) => { try { return JSON.parse(sourceKey).at(-1) } catch { return sourceKey } }
const capturedOf = (attempt, sourceKey) => attempt.request?.requestedSources?.find(item => item.sourceKey === sourceKey) ?? null
const duration = (start, end) => { const ms = Date.parse(end) - Date.parse(start); return Number.isFinite(ms) ? ms : null }

const syncRange = request => ({ startDate: request?.syncStart ?? null, endDate: request?.syncEnd ?? null,
  start: request?.window?.start ?? null, end: request?.window?.end ?? null,
  timeZone: request?.timeZone ?? request?.window?.timeZone ?? null, backfill: request?.backfill === true })

const timedEntry = ({ index, method, path, ok, status, code, durationMs }) => ({ index, method, path, ok, status, code, durationMs })
const sealedEntry = (request, index) => ({ index, method: request.method, path: request.path, ok: !request.error,
  status: request.error?.status ?? null, code: request.error?.code ?? null, durationMs: null })

function requests(receipt, evidence) {
  if (Array.isArray(receipt?.requestLog)) {
    const entries = receipt.requestLog.map(timedEntry)
    return { timing: 'recorded', summary: requestSummary(entries), entries }
  }
  if (!Array.isArray(evidence?.requests)) return { timing: 'none', summary: null, entries: [] }
  const entries = evidence.requests.map(sealedEntry)
  return { timing: 'not-recorded', entries,
    summary: { count: entries.length, failed: entries.filter(entry => !entry.ok).length, slowestMs: null, totalMs: null } }
}

const gapCounts = gaps => [...(gaps ?? []).reduce((counts, gap) => {
  const code = typeof gap === 'string' ? gap : gap?.code
  return code ? counts.set(code, (counts.get(code) ?? 0) + 1) : counts
}, new Map())].map(([code, count]) => ({ code, count }))

function why(run, queries) {
  const receipt = run.receipt ?? {}
  const rejected = receipt.rejectedMembers?.length ?? 0
  return [...(receipt.reason ? [{ code: receipt.reason }] : []),
    ...queries.filter(item => item.status != null && item.status !== 'complete').map(item =>
      ({ code: 'QUERY_INCOMPLETE', sourceId: item.sourceId, status: item.status, error: item.error?.code ?? null })),
    ...(rejected ? [{ code: 'members-quarantined', count: rejected }] : []),
    ...gapCounts(receipt.gaps)]
}

export function sourceTrace({ attempt, run, evidence }) {
  const captured = capturedOf(attempt, run.sourceKey)
  const adapter = captured?.adapter ?? null, descriptor = captured?.descriptor ?? null, receipt = run.receipt ?? null
  const queries = queriesOf(adapter, descriptor, receipt, evidence)
  const provider = providerOf(adapter)
  return { schema: 'qa-progress-source-trace/v1', attemptId: attempt.attemptId, sourceKey: run.sourceKey,
    sourceId: sourceIdOf(attempt, run.sourceKey), adapter, provider, site: siteOf(adapter, descriptor, receipt),
    state: run.state, startedAt: run.startedAt ?? null, finishedAt: run.finishedAt ?? null,
    durationMs: duration(run.startedAt, run.finishedAt), syncRange: syncRange(attempt.request), queries,
    ...(provider === 'retained-file' ? { file: { path: descriptor?.path ?? null, sha256: descriptor?.sha256 ?? null } } : {}),
    requests: requests(receipt, evidence), why: why(run, queries) }
}

import { sourceKey } from '../sync/contract.mjs'
const parse = value => { try { return JSON.parse(value) } catch { return null } }
function capturedReads(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sync_attempts'").get()) return []
  return db.prepare(`SELECT r.*, a.request_json, a.parent_attempt_id
    FROM sync_source_runs r JOIN sync_attempts a ON a.attempt_id=r.attempt_id
    WHERE r.source_key=? ORDER BY r.generation`).all(sourceKey('github-automation-prs')).map(row => {
      const request = parse(row.request_json)
      const captures = Array.isArray(request?.requestedSources) ?
        request.requestedSources.filter(source => source?.sourceKey === row.source_key) : []
      return { attemptId: row.attempt_id, parentAttemptId: row.parent_attempt_id,
        sourceKey: row.source_key, generation: row.generation, state: row.state,
        captured: captures.length === 1 ? captures[0] : null, receipt: parse(row.receipt_json) }
    })
}
export function latestPrRead(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sync_source_runs'").get()) return null
  const policyCandidates = capturedReads(db)
  const provenance = policyCandidates.filter(run => ['succeeded', 'partial'].includes(run.state) && run.captured && run.receipt)
    .map(({ state, captured, receipt }) => ({ state, captured, receipt }))
  const row = policyCandidates.findLast(run => ['succeeded', 'partial', 'failed', 'interrupted'].includes(run.state))
  if (!row) return { provenance, policyCandidates }
  return { state: row.state, generation: row.generation, readAt: row.receipt?.readAt ?? null,
    sourceId: row.receipt?.source?.id ?? null, reason: row.receipt?.reason ?? null, provenance, policyCandidates }
}

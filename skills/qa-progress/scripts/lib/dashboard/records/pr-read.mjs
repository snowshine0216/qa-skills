import { sourceKey } from '../sync/contract.mjs'
const parse = value => { try { return JSON.parse(value) } catch { return null } }
function provenance(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sync_attempts'").get()) return []
  return db.prepare(`SELECT r.state, r.source_key, r.receipt_json, a.request_json
    FROM sync_source_runs r JOIN sync_attempts a ON a.attempt_id=r.attempt_id
    WHERE r.source_key=? AND r.state IN ('succeeded','partial') ORDER BY r.generation`)
    .all(sourceKey('github-automation-prs')).flatMap(row => {
      const request=parse(row.request_json), receipt=parse(row.receipt_json)
      const captures=Array.isArray(request?.requestedSources) ? request.requestedSources.filter(source=>source?.sourceKey===row.source_key) : []
      return Array.isArray(captures) && captures.length===1 && receipt ?
        [{state:row.state,captured:captures[0],receipt}] : []
    })
}
export function latestPrRead(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sync_source_runs'").get()) return null
  const row=db.prepare(`SELECT state, generation, receipt_json FROM sync_source_runs
    WHERE source_key=? AND state IN ('succeeded','partial','failed','interrupted') ORDER BY generation DESC LIMIT 1`)
    .get(sourceKey('github-automation-prs'))
  if (!row) return { provenance:provenance(db) }
  const receipt=parse(row.receipt_json)
  return { state:row.state,generation:row.generation,readAt:receipt?.readAt ?? null,
    sourceId:receipt?.source?.id ?? null,reason:receipt?.reason ?? null,provenance:provenance(db) }
}

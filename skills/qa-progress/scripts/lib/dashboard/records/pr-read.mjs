import { sourceKey } from '../sync/contract.mjs'
export function latestPrRead(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sync_source_runs'").get()) return null
  const row=db.prepare(`SELECT state, generation, receipt_json FROM sync_source_runs
    WHERE source_key=? AND state IN ('succeeded','partial','failed','interrupted') ORDER BY generation DESC LIMIT 1`)
    .get(sourceKey('github-automation-prs'))
  if (!row) return null
  const receipt=row.receipt_json ? JSON.parse(row.receipt_json) : null
  return { state:row.state,generation:row.generation,readAt:receipt?.readAt ?? null,
    sourceId:receipt?.source?.id ?? null,reason:receipt?.reason ?? null }
}

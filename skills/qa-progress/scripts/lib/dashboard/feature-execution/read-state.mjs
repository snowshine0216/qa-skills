import { sourceKey } from '../sync/contract.mjs'
export function latestFeatureRead(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sync_source_runs'").get()) return null
  const row = db.prepare(`SELECT r.*, a.request_json FROM sync_source_runs r
    JOIN sync_attempts a ON a.attempt_id=r.attempt_id WHERE r.source_key=? ORDER BY r.generation DESC LIMIT 1`)
    .get(sourceKey('local-feature-execution'))
  if (!row) return null
  const receipt = row.receipt_json ? JSON.parse(row.receipt_json) : null
  const request = JSON.parse(row.request_json)
  return { state: row.state, generation: row.generation, requestedWindow: request.window,
    readAt: receipt?.readAt ?? row.finished_at ?? null, reason: receipt?.reason ?? null,
    lastSuccessful: receipt?.lastSuccessful ?? null, source: receipt?.source ?? null,
    action: receipt?.action ?? 'Inspect retained native source evidence and its independent acquisition receipt.' }
}

export function featureReadExtension(db) {
  const featureRead = latestFeatureRead(db)
  return featureRead ? { featureRead } : {}
}

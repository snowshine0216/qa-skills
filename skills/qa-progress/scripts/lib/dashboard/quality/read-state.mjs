import { sourceKey } from '../sync/contract.mjs'
export function attributionReadExtension(db) {
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sync_source_runs'").get())return {}
 const row=db.prepare(`SELECT r.*,a.request_json FROM sync_source_runs r JOIN sync_attempts a ON a.attempt_id=r.attempt_id
  WHERE r.source_key=? ORDER BY r.generation DESC LIMIT 1`).get(sourceKey('jira-issue-attribution'))
 if(!row)return {}
 const receipt=row.receipt_json?JSON.parse(row.receipt_json):null
 return {attributionRead:{state:row.state,generation:row.generation,readAt:receipt?.readAt??row.finished_at??null,
  reason:receipt?.reason??null,requestedWindow:JSON.parse(row.request_json).window,lastSuccessful:receipt?.lastSuccessful??null}}
}

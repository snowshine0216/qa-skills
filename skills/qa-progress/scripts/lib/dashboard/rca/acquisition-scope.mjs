import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { digest } from '../sync/contract.mjs'
function bindingOf(row) {
  try {
    const request = JSON.parse(row.request_json), receipt = JSON.parse(row.receipt_json)
    if (!Array.isArray(request?.requestedSources) || !receipt?.source) return []
    const captured = request.requestedSources.find(source => source?.sourceKey === row.source_key)
    if (captured?.adapter !== 'jira-rca-candidates/v1' || !captured.descriptor ||
      captured.fingerprint !== digest(captured.descriptor)) return []
    return [{ source: receipt.source, attemptId: row.attempt_id, sourceKey: row.source_key,
      fingerprint: captured.fingerprint, site: captured.descriptor.site, mode: captured.descriptor.mode,
      package: captured.descriptor.package ?? null }]
  } catch { return [] }
}
function committedBindings(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sync_source_runs'").get()) return []
  return db.prepare(`SELECT a.attempt_id, a.request_json, r.source_key, r.receipt_json FROM sync_source_runs r
    JOIN sync_attempts a ON a.attempt_id = r.attempt_id WHERE r.state IN ('succeeded', 'partial')`).all().flatMap(bindingOf)
}
// This is a read sidecar derived from committed orchestration, never descriptor metadata.
export function rcaScopeSources(db, sources) {
  if (!sources.some(source => source.envelope?.rcaEvidence)) return sources
  const bindings = committedBindings(db)
  return sources.map(source => {
    if (!source.envelope?.rcaEvidence) return source
    const matching = bindings.filter(binding => binding.source.id === source.id &&
      binding.source.path === source.path && binding.source.sha256 === source.sha256)
    const meanings = [...new Set(matching.map(binding => canonicalJson([binding.fingerprint, binding.site, binding.mode, binding.package])))]
    return { ...source, rcaAcquisition: meanings.length === 1 ? matching[0] : null }
  })
}

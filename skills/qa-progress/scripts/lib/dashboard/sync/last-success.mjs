export function lastSuccess(db, sourceKey, generation) {
  const row = db.prepare(`SELECT attempt_id, receipt_json FROM sync_source_runs
    WHERE source_key = ? AND generation < ? AND state IN ('succeeded', 'partial')
    ORDER BY generation DESC LIMIT 1`).get(sourceKey, generation)
  return row ? { attemptId: row.attempt_id, sourceKey,
    receipt: { ...JSON.parse(row.receipt_json), lastSuccessful: null } } : null
}

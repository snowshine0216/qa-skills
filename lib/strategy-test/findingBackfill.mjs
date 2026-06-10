// Pure: stamp a namespaced finding_id on any record lacking one, without mutating
// the inputs. Back-filled ids use the `backfill-<runId>:<index>:0` namespace —
// distinct from both committer ids (<unit_id>:<gen>:<seq>) and QPO's AF-*.
export function backfillFindingIds(records, { runId }) {
  return (records || []).map((rec, i) => {
    if (rec && typeof rec.finding_id === 'string' && rec.finding_id.length > 0) return rec
    return { ...rec, finding_id: `backfill-${runId}:${i}:0` }
  })
}

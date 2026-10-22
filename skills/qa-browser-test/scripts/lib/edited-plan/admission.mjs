export function assertRunWideAdmission(ledger, requestedShard) {
  const conflict = Object.entries(ledger?.shards ?? {}).find(([shard, state]) => (
    shard !== requestedShard && typeof state?.active_request === 'string'
      && state.active_request.length > 0
  ))
  if (!conflict) return
  const [shard, state] = conflict
  throw new Error(
    `EDITED_PLAN_RUN_ACTIVE_REQUEST_CONFLICT: ${state.active_request} in ${shard} is still uncommitted`,
  )
}

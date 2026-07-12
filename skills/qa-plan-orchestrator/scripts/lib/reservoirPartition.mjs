// Pure: split a reservoir projection into usable entries vs skipped-article
// warnings. One malformed XF article never wipes the whole reservoir — it is
// skipped with a warning. Only a fully-empty result (every article errored) is
// a failure. Fixes spec §1.2 root cause 5 (PARSE_ERROR whole-reservoir wipe).
export function partitionReservoirProjection(projection) {
  const entries = (projection && projection.entries) || []
  const errors = (projection && projection.errors) || []
  const status = entries.length === 0 && errors.length > 0 ? 'failed' : 'ok'
  return { entries, skippedWarnings: [...errors], status }
}

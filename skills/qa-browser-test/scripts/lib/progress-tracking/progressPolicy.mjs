// Pure: progress-sharding size/count policy constants. See
// plan-shared-context.md Global Constraints — "Progress policy: at most 40
// units per shard; target scaffold size 24 KiB; hard scaffold ceiling 32 KiB."
//
// `target_scaffold_bytes` is the soft boundary partitionProgressUnits packs
// toward (a unit whose bytes would cross it starts a new shard);
// `hard_scaffold_ceiling_bytes` is the absolute limit a single already-atomic
// unit may occupy alone — crossing it throws PROGRESS_UNIT_TOO_LARGE rather
// than silently producing an oversized shard.

export const MAX_UNITS_PER_SHARD = 40
export const TARGET_SCAFFOLD_BYTES = 24 * 1024 // 24576
export const HARD_SCAFFOLD_CEILING_BYTES = 32 * 1024 // 32768

// Frozen so callers can pass it straight through to partitionProgressUnits
// without accidentally mutating the shared default (CLAUDE.md: no shared
// mutable state).
export const DEFAULT_PROGRESS_POLICY = Object.freeze({
  max_units_per_shard: MAX_UNITS_PER_SHARD,
  target_scaffold_bytes: TARGET_SCAFFOLD_BYTES,
  hard_scaffold_ceiling_bytes: HARD_SCAFFOLD_CEILING_BYTES,
})

// Pure: object-shard sizing policy constants shared by the layout (Task 6),
// store (Task 7), and any future assembly/validation code. See
// plan-shared-context.md's Global Constraints — "Object policy: target shard
// size 48 KiB canonical bytes; hard shard ceiling 64 KiB" — and ADR 0027
// decision 4. Byte counts, not character counts: every consumer measures
// against canonicalLeanJson's UTF-8 bytes (lib/canonical-json.mjs).

const KIB = 1024

/** Target canonical-byte size a shard aims to stay at or under. */
export const OBJECTS_SHARD_TARGET_BYTES = 48 * KIB // 49152

/** Hard canonical-byte ceiling no shard may ever exceed. */
export const OBJECTS_SHARD_CEILING_BYTES = 64 * KIB // 65536

/**
 * Default policy object passed to partitionObjectsAggregate/
 * validateObjectLayout (objectsLayout.mjs) when a caller has no
 * run-specific override. Frozen — callers must spread to override a field
 * rather than mutate this shared constant.
 */
export const DEFAULT_OBJECTS_POLICY = Object.freeze({
  targetBytes: OBJECTS_SHARD_TARGET_BYTES,
  ceilingBytes: OBJECTS_SHARD_CEILING_BYTES,
})

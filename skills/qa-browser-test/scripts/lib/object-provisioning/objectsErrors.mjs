// Pure: stable error identity for the object repository boundary
// (objectsRepository.mjs). Mirrors progressErrors.mjs — callers dispatch on
// `err.code`, never on message text.

export class ObjectsRepositoryError extends Error {
  constructor(code, message, context = {}, options = {}) {
    super(`${code}: ${message}`, options)
    // Identity is assigned AFTER the context spread: context is
    // caller-supplied (e.g. runDir, legacyPath, canonicalDir) and must never
    // be able to rewrite this error's own identity fields.
    Object.assign(this, context, { name: 'ObjectsRepositoryError', code, message: this.message })
  }
}

/**
 * Pure: construct an ObjectsRepositoryError with a stable `code`.
 */
export const objectsError = (code, message, context = {}, options = {}) =>
  new ObjectsRepositoryError(code, message, context, options)

// No canonical (sharded) objects artifact was found alongside a missing
// legacy monolith — the repository-native readObjectsManifest has nothing to
// read. NOTE: objectsManifest.mjs re-exports a WRAPPED readObjectsManifest
// that catches this specific code and resolves to `null` instead, preserving
// the pre-repository "missing → null" contract that atomicUnitCommit.mjs and
// reconciler.mjs already depend on — see objectsRepository.mjs.
export const OBJECTS_MISSING = 'OBJECTS_MISSING'

// Both the legacy monolith (objects_to_create.json) and the canonical
// directory (objects_to_create/) exist under the same run dir. Per
// plan-shared-context.md Global Constraints, ordinary reads fail closed
// rather than guessing which form is authoritative.
export const OBJECTS_LAYOUT_AMBIGUOUS = 'OBJECTS_LAYOUT_AMBIGUOUS'

// readObjectsManifest resolved to a format with no aggregate to snapshot yet
// (the canonical-only detection stub — full shard/manifest assembly is
// Task 7). Named so a caller sees a domain error instead of a raw
// TypeError from canonicalLeanJson(null)/sha256Bytes.
export const OBJECTS_SNAPSHOT_UNAVAILABLE = 'OBJECTS_SNAPSHOT_UNAVAILABLE'

// A bare (unqualified) object identity resolved to entries in more than one
// collection, or to more than one entry within the same collection —
// resolveQualifiedObject refuses to guess; the caller must qualify the
// identity as "<collection>/<key>".
export const OBJECT_IDENTITY_AMBIGUOUS = 'OBJECT_IDENTITY_AMBIGUOUS'

// An identity (bare or qualified) did not resolve to any entry.
export const OBJECT_IDENTITY_NOT_FOUND = 'OBJECT_IDENTITY_NOT_FOUND'

// Task 8 (Increment 2 activation): updateObjectsManifest was asked to mutate
// a run whose only objects artifact is the legacy objects_to_create.json
// monolith. Reads of a legacy monolith stay allowed (readObjectsManifest);
// only mutation is blocked — the run must first migrate to the canonical
// objects_to_create/ directory (see run-artifacts/migrateObjectsArtifact.mjs,
// Task 9) before updateObjectsManifest can transform it again.
export const OBJECTS_MIGRATION_REQUIRED = 'OBJECTS_MIGRATION_REQUIRED'

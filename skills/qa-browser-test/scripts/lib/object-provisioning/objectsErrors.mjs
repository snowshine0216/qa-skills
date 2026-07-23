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

// Checklist 2 / Task 2 (fix A4): a component-aware object creator result
// (result.components is an array) carries it EMPTY. Explicit-but-empty is not
// the same as omitted (the legacy, non-component path) — a component-aware
// result must live-verify at least one component, or a creator that cannot
// verify anything simply omits the `components` key and reports legacy-style.
export const OBJECT_RESULT_COMPONENTS_EMPTY = 'OBJECT_RESULT_COMPONENTS_EMPTY'

// One `components[].status` ('ready'|'failed' only at this level) disagrees
// with its own `verification.status` (the Task-1 record) — the two must
// always agree. Also fires when the component-level status is anything other
// than 'ready'/'failed' (e.g. 'unverified'): that value is legacy/adapter
// semantics (Task 3), never a fresh creator result — a creator that did not
// verify a component simply omits it rather than asserting a status its own
// evidence does not back.
export const OBJECT_COMPONENT_STATUS_CONFLICT = 'OBJECT_COMPONENT_STATUS_CONFLICT'

// A component-aware result's top-level `status` is present ALONGSIDE a
// non-empty `components[]` and disagrees with the status `deriveObjectStatus`
// would derive from those components. Top-level `status` is otherwise
// IGNORED for commit purposes once components are present — this code fires
// only on an explicit, irreconcilable disagreement, never a silent override.
export const OBJECT_RESULT_STATUS_CONFLICT = 'OBJECT_RESULT_STATUS_CONFLICT'

// At least one `components[].verification` record failed
// validateComponentRecord (componentReadiness.mjs) — structurally invalid
// evidence must never reach canonical commit. Rejected atomically, before any
// write: no manifest, meta.json, events.jsonl, or usage write happens for
// this commit attempt; result.json is left exactly as the creator wrote it,
// for diagnosis.
export const OBJECT_COMPONENT_EVIDENCE_INVALID = 'OBJECT_COMPONENT_EVIDENCE_INVALID'

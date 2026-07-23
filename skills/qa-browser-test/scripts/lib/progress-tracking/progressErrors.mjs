// Pure: stable error identity for the progress repository boundary
// (progressRepository.mjs). Mirrors the existing
// skills/strategy-object-inventory/scripts/lib/inventoryErrors.mjs shape —
// callers dispatch on `err.code`, never on message text.

export class ProgressRepositoryError extends Error {
  constructor(code, message, context = {}, options = {}) {
    super(`${code}: ${message}`, options)
    // Identity is assigned AFTER the context spread: context is
    // caller-supplied (e.g. runDir, legacyPath, canonicalDir) and must never
    // be able to rewrite this error's own identity fields.
    Object.assign(this, context, { name: 'ProgressRepositoryError', code, message: this.message })
  }
}

/**
 * Pure: construct a ProgressRepositoryError with a stable `code`.
 */
export const progressError = (code, message, context = {}, options = {}) =>
  new ProgressRepositoryError(code, message, context, options)

// No canonical (sharded) progress artifact was found alongside a missing
// legacy file — readProgress has nothing to read.
export const PROGRESS_MISSING = 'PROGRESS_MISSING'

// Both the legacy monolith and the canonical directory exist under the same
// run dir. Per plan-shared-context.md Global Constraints, ordinary reads
// fail closed rather than guessing which form is authoritative.
export const PROGRESS_LAYOUT_AMBIGUOUS = 'PROGRESS_LAYOUT_AMBIGUOUS'

// readProgress resolved to a format with no assembled text to snapshot yet
// (the canonical-only detection stub — full shard assembly is Task 12).
// Named so a caller sees a domain error instead of a raw crypto TypeError
// from sha256Bytes(null).
export const PROGRESS_SNAPSHOT_UNAVAILABLE = 'PROGRESS_SNAPSHOT_UNAVAILABLE'

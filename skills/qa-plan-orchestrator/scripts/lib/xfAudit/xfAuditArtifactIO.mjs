// XF-audit artifact I/O helpers (batch-6). Extracted out of runPhase4_5.mjs,
// which re-exports both names for back-compat (see its own comment) —
// consumers that need these (loadXfFeatureContext.mjs for optional-input
// reads, dispatchXfAuditor.mjs for the corrupt-audit guard) import this, the
// physical home, rather than reaching into the phase driver.
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'

/**
 * Loads an existing xf_audit.json from disk. Returns null if the file is absent
 * (ENOENT). Throws a clear, path-named Error if the file exists but is malformed —
 * silent re-dispatch on a corrupt audit would overwrite operator-visible state with
 * no signal, so the only safe option is to fail loudly.
 *
 * @param {string} auditPath
 * @returns {object|null}
 */
export function loadExistingAuditOrThrow(auditPath) {
  let raw
  try {
    raw = readFileSync(auditPath, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new Error(`malformed JSON in ${auditPath}: ${err.message}. Delete or repair the file, then re-run with --resume.`)
  }
}

// Reads an optional file, returning null ONLY when the file does not exist (ENOENT).
// Permission errors, EISDIR, etc. propagate — those are real failures masquerading
// as "missing optional input" was the bug we are fixing.
export async function readOptionalFile(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
}

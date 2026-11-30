// V3.2: a `not-testable` verdict is allowed only when results.json proves it:
// not_testable: { category: <one of NOT_TESTABLE_CATEGORIES>, reason: <non-empty string> }.
// The same shape as blockedGuard.mjs. Pure, except notTestableRefusal, whose only I/O is the injected deps.readJson.
import { join } from 'node:path'

const RESULTS_FILE = 'results.json'

export const NOT_TESTABLE_CATEGORIES = Object.freeze(['unsupported-surface', 'needs-hardware', 'needs-human-judgement', 'third-party', 'other'])

const isText = (v) => typeof v === 'string' && v.trim() !== ''
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** results → null when the not-testable evidence is complete, else the first missing field's name. */
export const missingNotTestableField = (results) => {
  const evidence = results?.not_testable
  if (!isPlainObject(evidence)) return 'not_testable'
  if (!NOT_TESTABLE_CATEGORIES.includes(evidence.category)) return 'not_testable.category'
  return isText(evidence.reason) ? null : 'not_testable.reason'
}

const describe = (e) => (e instanceof Error ? e.message : String(e))
const refused = (text) => ({ code: 2, stdout: '', stderr: `defect-verify: refused: ${text}\n` })

const readResults = (runDir, deps) => {
  try {
    return { results: deps.readJson(join(runDir, RESULTS_FILE)) }
  } catch (e) {
    return { error: describe(e) }
  }
}

const missingLine = (field) =>
  `a not-testable verdict needs results.json not_testable { category: ${NOT_TESTABLE_CATEGORIES.join(', ')}; reason }; missing or invalid: ${field}`

/** null when the run may go on; else the exit-2 refusal. claimed: the caller asserts not-testable (apply --verdict not-testable). */
export const notTestableRefusal = (runDir, deps, { claimed = false } = {}) => {
  const { results, error } = readResults(runDir, deps)
  if (error !== undefined) return claimed ? refused(`a not-testable verdict needs a readable results.json: ${error}`) : null
  if (!claimed && results?.verdict !== 'not-testable') return null
  const field = missingNotTestableField(results)
  return field === null ? null : refused(missingLine(field))
}

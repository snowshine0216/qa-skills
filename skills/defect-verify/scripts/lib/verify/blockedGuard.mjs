// P4.1: an auto-mode `blocked` is allowed only when results.json proves it:
// blocked: { reason: <non-empty string>, workarounds: [<non-empty string>, ...] }.
// Pure, except blockedRefusal, whose only I/O is the injected deps.readJson.
import { join } from 'node:path'

const RESULTS_FILE = 'results.json'

const isText = (v) => typeof v === 'string' && v.trim() !== ''
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** results → null when blocked evidence is complete, else the first missing field's name. */
export const missingBlockedField = (results) => {
  const blocked = results?.blocked
  if (!isPlainObject(blocked)) return 'blocked'
  if (!isText(blocked.reason)) return 'blocked.reason'
  const w = blocked.workarounds
  return Array.isArray(w) && w.length > 0 && w.every(isText) ? null : 'blocked.workarounds'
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
  `a blocked verdict needs results.json blocked { reason, workarounds: [...] }; missing or empty: ${field}`

/** null when the run may go on; else the exit-2 refusal. claimed: the caller asserts blocked (apply --verdict blocked). */
export const blockedRefusal = (runDir, deps, { claimed = false } = {}) => {
  const { results, error } = readResults(runDir, deps)
  if (error !== undefined) return claimed ? refused(`a blocked verdict needs a readable results.json: ${error}`) : null
  if (!claimed && results?.verdict !== 'blocked') return null
  const field = missingBlockedField(results)
  return field === null ? null : refused(missingLine(field))
}

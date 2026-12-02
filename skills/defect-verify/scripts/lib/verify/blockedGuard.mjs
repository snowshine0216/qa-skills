// P4.1: an auto-mode `blocked` is allowed only when results.json proves it:
// blocked: { category: <one of BLOCKED_CATEGORIES>, reason: <non-empty string>, workarounds: [<non-empty string>, ...] }.
// The category is the harness scorecard's Why blocked group (recorded as blocked_category, stageFacts.mjs).
// Pure, except blockedRefusal, whose only I/O is the injected deps.readJson.
// The refusal names the workarounds to try; the fallback env only while the fallback is on (V2.4).
import { join } from 'node:path'
import { fallbackEnabledOf, fallbackSlotOf } from './triage.mjs'

const RESULTS_FILE = 'results.json'

export const BLOCKED_CATEGORIES = Object.freeze(['feature-flag', 'access', 'data', 'env-down', 'inclusion-unknown', 'other'])

const isText = (v) => typeof v === 'string' && v.trim() !== ''
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** results → null when blocked evidence is complete, else the first missing field's name. */
export const missingBlockedField = (results) => {
  const blocked = results?.blocked
  if (!isPlainObject(blocked)) return 'blocked'
  if (!BLOCKED_CATEGORIES.includes(blocked.category)) return 'blocked.category'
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

/** env → the workarounds a blocked verdict should have tried, as one clause. Pure. */
export const workaroundsHint = (env) => {
  const fallback = fallbackEnabledOf(env) ? [`the fallback env ${fallbackSlotOf(env)}`] : []
  const tries = ['another ready env', ...fallback, 'another account that passes the gate', 'an inventory object', 'creating the fixture']
  return `try: ${tries.join(', ')}`
}

const missingLine = (field, env) =>
  `a blocked verdict needs results.json blocked { category: ${BLOCKED_CATEGORIES.join(', ')}; reason; workarounds: [...] }; missing or invalid: ${field} (${workaroundsHint(env)})`

/** null when the run may go on; else the exit-2 refusal. claimed: the caller asserts blocked (apply --verdict blocked). */
export const blockedRefusal = (runDir, deps, { claimed = false } = {}) => {
  const { results, error } = readResults(runDir, deps)
  if (error !== undefined) return claimed ? refused(`a blocked verdict needs a readable results.json: ${error}`) : null
  if (!claimed && results?.verdict !== 'blocked') return null
  const field = missingBlockedField(results)
  return field === null ? null : refused(missingLine(field, deps.env))
}

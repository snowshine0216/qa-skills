// Rule pack `qa-review-rules/v1`: validation (closed vocabulary) and loading. Pure:
// the caller reads the file and passes its text; the pack version is the sha8 of it.
import { sha8 } from '../../../../../lib/qa-review/index.mjs'
import { PREDICATE_KEYS, REGEX_KEYS, REGEX_MAX, compileRegex, ruleErrors } from './packRule.mjs'

export { PREDICATE_KEYS, REGEX_MAX }

export const PACK_API_VERSION = 'qa-review-rules/v1'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const check = (ok, message) => (ok ? [] : [message])

const isDays = (v) => Number.isInteger(v) && v >= 0

// Window params checked when present (SPEC-duplicates-and-login D1: duplicateWindowDays).
const paramErrors = (params) => (isObject(params) && 'duplicateWindowDays' in params
  ? check(isDays(params.duplicateWindowDays), 'params.duplicateWindowDays: must be a whole number of days (0 or more)')
  : [])

const headerErrors = (p, opts) => [
  ...check(p.apiVersion === PACK_API_VERSION, `apiVersion: must be ${PACK_API_VERSION}`),
  ...check(typeof p.adapter === 'string' && (!opts.adapter || p.adapter === opts.adapter),
    `adapter: must be ${opts.adapter ?? 'an adapter id'}`),
  ...check(p.params === undefined || isObject(p.params), 'params: must be an object'),
  ...paramErrors(p.params),
  ...check(Array.isArray(p.rules), 'rules: must be an array'),
]

// Optional `handoff: { permissionPatterns }` (SPEC-handoff "Allowed actions"): closed keys,
// each pattern a regex that compiles case-insensitively, at most REGEX_MAX characters.
const HANDOFF_KEYS = Object.freeze(['permissionPatterns'])

const compilesCaseInsensitive = (source) => {
  try {
    return new RegExp(source, 'i') instanceof RegExp
  } catch {
    return false
  }
}

const patternErrors = (source, path) => {
  if (typeof source !== 'string' || source === '') return [`${path}: must be a non-empty regex string`]
  if (source.length > REGEX_MAX) return [`${path}: regex is ${source.length} characters; at most ${REGEX_MAX}`]
  return check(compilesCaseInsensitive(source), `${path}: invalid regex`)
}

const handoffErrors = (h) => {
  if (h === undefined) return []
  if (!isObject(h)) return ['handoff: must be an object']
  const unknown = Object.keys(h).filter((k) => !HANDOFF_KEYS.includes(k)).map((k) => `handoff.${k}: unknown key`)
  const list = h.permissionPatterns
  if (!Array.isArray(list) || list.length === 0) return [...unknown, 'handoff.permissionPatterns: must be a non-empty array of regex strings']
  return [...unknown, ...list.flatMap((source, i) => patternErrors(source, `handoff.permissionPatterns[${i}]`))]
}

const rulesErrors = (rules, opts) =>
  Array.isArray(rules) ? rules.flatMap((r, i) => ruleErrors(r, i, rules.slice(0, i).map((x) => x?.id), opts)) : []

/**
 * @param p parsed pack JSON
 * @param opts { signalIds?: string[] (the adapter's signal vocabulary), adapter?: string }
 * @returns {{ ok: boolean, errors: string[] }}
 */
export const validatePack = (p, opts = {}) => {
  if (!isObject(p)) return { ok: false, errors: ['pack: must be an object'] }
  const errors = [...headerErrors(p, opts), ...handoffErrors(p.handoff), ...rulesErrors(p.rules, opts)]
  return { ok: errors.length === 0, errors }
}

const deepFreeze = (value) => {
  if (value === null || typeof value !== 'object') return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}

// Each regex is compiled once here; predicates only run the compiled objects.
const compileRule = (r) =>
  [r.id, Object.fromEntries(REGEX_KEYS.filter((k) => k in r.when).map((k) => [k, compileRegex(r.when[k])]))]

const parse = (text) => {
  try {
    return { value: JSON.parse(text) }
  } catch (error) {
    return { error: `pack: not valid JSON (${error.message})` }
  }
}

/** @returns {{ ok, errors, pack: object|null, sha: string|null, compiled: object }} */
export const loadPack = (text, opts = {}) => {
  const parsed = parse(text)
  if (parsed.error) return { ok: false, errors: [parsed.error], pack: null, sha: null, compiled: {} }
  const { ok, errors } = validatePack(parsed.value, opts)
  if (!ok) return { ok, errors, pack: null, sha: null, compiled: {} }
  const pack = deepFreeze(parsed.value)
  return { ok, errors, pack, sha: sha8(text), compiled: Object.freeze(Object.fromEntries(pack.rules.map(compileRule))) }
}

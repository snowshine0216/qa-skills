// Validation of one rule of a `qa-review-rules/v1` pack. Pure; returns error strings
// prefixed with the rule's position and id, e.g. `rules[2] (R-ENV-TRIGGER).when.foo: …`.
import { CLASS_TOKENS } from '../../../../../lib/qa-review/index.mjs'
import { unknownVariables } from './notes.mjs'

export const PREDICATE_KEYS = Object.freeze([
  'jobState', 'signalsAny', 'signalsAll', 'signalsNone', 'retry', 'unresolvedAny', 'messageMatches', 'specMatches', 'tcIn',
])
export const REGEX_KEYS = Object.freeze(['messageMatches', 'specMatches'])
export const REGEX_MAX = 200
export const FAMILIES = Object.freeze(['not-assessed', 'env', 'prior'])
export const TERMINAL_FAMILIES = Object.freeze(['not-assessed', 'env'])
export const RULE_ID = /^R-[A-Z0-9]+(?:-[A-Z0-9]+)*$/
const JOB_STATES = Object.freeze(['passed', 'failed', 'unstable', 'running', 'not-built', 'disabled', 'aborted'])
const RETRY_VALUES = Object.freeze(['consistent', 'flaky', 'single'])
const PRIOR_CLASSES = Object.freeze(['SCRIPT', 'POSSIBLE PROD'])

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isNonEmptyString = (v) => typeof v === 'string' && v.trim() !== ''
const check = (ok, message) => (ok ? [] : [message])

const listOf = (arg, allowed, what) => {
  if (!Array.isArray(arg) || arg.length === 0 || !arg.every(isNonEmptyString)) return ['must be a non-empty array of strings']
  return allowed ? arg.filter((v) => !allowed.includes(v)).map((v) => `unknown ${what} ${v}`) : []
}

export const compileRegex = (source) => {
  try {
    return new RegExp(source)
  } catch {
    return null
  }
}

const regexErrors = (arg) => {
  if (typeof arg !== 'string' || arg === '') return ['must be a non-empty regex string']
  if (arg.length > REGEX_MAX) return [`regex is ${arg.length} characters; at most ${REGEX_MAX}`]
  return check(compileRegex(arg) !== null, 'invalid regex')
}

const argErrors = (key, arg, opts) => {
  if (REGEX_KEYS.includes(key)) return regexErrors(arg)
  if (key === 'jobState') return listOf(arg, JOB_STATES, 'job state')
  if (key === 'retry') return listOf(arg, RETRY_VALUES, 'retry value')
  if (key.startsWith('signals')) return listOf(arg, opts.signalIds ?? null, 'signal')
  return listOf(arg, null)
}

const whenErrors = (when, opts) => {
  if (!isObject(when)) return [['when', 'must be an object']]
  if (Object.keys(when).length === 0) return [['when', 'needs at least one predicate']]
  return Object.entries(when).flatMap(([key, arg]) => {
    if (!PREDICATE_KEYS.includes(key)) return [[`when.${key}`, 'unknown predicate']]
    return argErrors(key, arg, opts).map((m) => [`when.${key}`, m])
  })
}

const classErrors = (cls) => {
  if (cls === 'KNOWN') return [['then.class', 'KNOWN is decided by the known-issue registry only, never by a pack']]
  return check(CLASS_TOKENS.includes(cls), ['then.class', `must be one of ${CLASS_TOKENS.join(', ')}`])
}

const terminalThenErrors = (then) => [
  ...check(then.terminal === true, ['then.terminal', 'must be true for a not-assessed or env rule']),
  ...classErrors(then.class),
  ...check(isNonEmptyString(then.note), ['then.note', 'must be a non-empty string']),
  ...(typeof then.note === 'string' ? unknownVariables(then.note).map((v) => ['then.note', `unknown variable {${v}}`]) : []),
]

const priorThenErrors = (then) => [
  ...check(then.terminal === false, ['then.terminal', 'must be false for a prior rule']),
  ...check(PRIOR_CLASSES.includes(then.prior), ['then.prior', 'must be SCRIPT or POSSIBLE PROD']),
]

const thenErrors = (family, then) => {
  if (!isObject(then)) return [['then', 'must be an object']]
  if (TERMINAL_FAMILIES.includes(family)) return terminalThenErrors(then)
  return family === 'prior' ? priorThenErrors(then) : []
}

/** Errors of rule `i`; `seen` = ids of the rules before it (duplicate check). */
export const ruleErrors = (r, i, seen, opts = {}) => {
  if (!isObject(r)) return [`rules[${i}]: must be an object`]
  const label = `rules[${i}] (${r.id})`
  const pairs = [
    ...check(typeof r.id === 'string' && RULE_ID.test(r.id), ['id', `must match ${RULE_ID}`]),
    ...check(!seen.includes(r.id), ['id', 'duplicate rule id']),
    ...check(FAMILIES.includes(r.family), ['family', `must be one of ${FAMILIES.join(', ')}`]),
    ...whenErrors(r.when, opts),
    ...thenErrors(r.family, r.then),
  ]
  return pairs.map(([path, message]) => `${label}.${path}: ${message}`)
}

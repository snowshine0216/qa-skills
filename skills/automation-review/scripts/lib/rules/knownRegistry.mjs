// Known-issue registry `qa-review-registry/v1` (SPEC-rule-engine "Known-issue registry"):
// validation and loading. Pure: the caller reads the file and passes its text.
// An entry matches a TC (caseKeys, or job + tcIds) AND a failure (signature or
// messageMatches, or anyFailure: true). Only an active entry needs a failure matcher:
// a seeded `proposed` entry may lack one until the owner adds it and activates it.
import { PLACEHOLDER_PATTERN, isValidTcId, parseCaseKey } from '../../../../../lib/qa-review/index.mjs'
import { isCalendarDate } from '../../../../../lib/qa-review/ids.mjs'
import { REGEX_MAX, compileRegex } from './packRule.mjs'

export const REGISTRY_API_VERSION = 'qa-review-registry/v1'
export const KNOWN_ID = /^K-\d{4}$/
export const STATUSES = Object.freeze(['active', 'proposed', 'retired'])
export const REASONS = Object.freeze(['jira', 'wont-fix', 'acceptable', 'baseline-refresh-suite'])
export const JIRA_KEY = /^[A-Z][A-Z0-9]+-\d+$/
export const SIGNATURE = /^[0-9a-f]{8}$/
export const NOTE_MAX = 1000

const ENTRY_KEYS = Object.freeze(['id', 'status', 'match', 'reason', 'jira', 'note', 'addedBy', 'addedAt', 'reviewBy', 'source', 'activatedAt', 'activatedFrom', 'retiredAt'])
const MATCH_KEYS = Object.freeze(['caseKeys', 'job', 'tcIds', 'signature', 'messageMatches', 'anyFailure'])
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isNonEmptyString = (v) => typeof v === 'string' && v.trim() !== ''
const isSet = (v) => v !== null && v !== undefined
const check = (ok, path, message) => (ok ? [] : [[path, message]])

export const emptyRegistry = () => ({ apiVersion: REGISTRY_API_VERSION, entries: [] })

/** The match names a failure: a signature, a messageMatches regex, or anyFailure: true. */
export const hasFailureMatcher = (match) =>
  isObject(match) && (match.anyFailure === true || isNonEmptyString(match.signature) || isNonEmptyString(match.messageMatches))

const isTcCaseKey = (key) => {
  const parsed = parseCaseKey(key)
  return parsed !== null && isValidTcId(parsed.tcId)
}

const listErrors = (list, path, ok, what) => {
  if (!Array.isArray(list) || list.length === 0) return [[path, 'must be a non-empty array']]
  return list.filter((v) => !ok(v)).map((v) => [path, `${JSON.stringify(v)} is not ${what}`])
}

const tcErrors = (m) => {
  const byKeys = isSet(m.caseKeys)
  const byJob = isSet(m.job) || isSet(m.tcIds)
  if (byKeys && byJob) return [['match', 'caseKeys and job + tcIds are exclusive']]
  if (byKeys) return listErrors(m.caseKeys, 'match.caseKeys', isTcCaseKey, 'adapter:job:tcId')
  if (!byJob) return [['match', 'needs caseKeys or job + tcIds']]
  return [...check(isNonEmptyString(m.job), 'match.job', 'must be a job name'), ...listErrors(m.tcIds, 'match.tcIds', isValidTcId, 'a TC id')]
}

const regexErrors = (source) => {
  if (!isNonEmptyString(source)) return [['match.messageMatches', 'must be a non-empty regex string']]
  if (source.length > REGEX_MAX) return [['match.messageMatches', `regex is ${source.length} characters; at most ${REGEX_MAX}`]]
  return check(compileRegex(source) !== null, 'match.messageMatches', 'invalid regex')
}

const failureErrors = (m, status) => {
  const set = [isSet(m.signature), isSet(m.messageMatches), m.anyFailure === true].filter(Boolean).length
  return [
    ...(isSet(m.signature) ? check(SIGNATURE.test(String(m.signature)), 'match.signature', 'must be 8 lowercase hex characters') : []),
    ...(isSet(m.messageMatches) ? regexErrors(m.messageMatches) : []),
    ...check(m.anyFailure === undefined || typeof m.anyFailure === 'boolean', 'match.anyFailure', 'must be a boolean'),
    ...check(set <= 1, 'match', 'signature, messageMatches and anyFailure are exclusive'),
    ...check(status !== 'active' || hasFailureMatcher(m), 'match', 'an active entry needs signature, messageMatches or anyFailure'),
  ]
}

const matchErrors = (m, status) => {
  if (!isObject(m)) return [['match', 'must be an object']]
  const unknown = Object.keys(m).filter((k) => !MATCH_KEYS.includes(k)).map((k) => [`match.${k}`, 'unknown key'])
  return [...unknown, ...tcErrors(m), ...failureErrors(m, status)]
}

/** Errors of an entry note: the text is shown verbatim (escaped), never templated. */
export const noteErrors = (note) => {
  if (!isNonEmptyString(note)) return [['note', 'must be a non-empty string']]
  return [
    ...check(note.length <= NOTE_MAX, 'note', `at most ${NOTE_MAX} characters`),
    ...check(!PLACEHOLDER_PATTERN.test(note), 'note', 'contains an angle-bracket placeholder'),
    ...check(!note.includes('{{'), 'note', 'contains a {{ template marker'),
    ...check(!CONTROL.test(note), 'note', 'contains a control character'),
  ]
}

const jiraErrors = (e) =>
  e.reason === 'jira'
    ? check(typeof e.jira === 'string' && JIRA_KEY.test(e.jira), 'jira', 'required (a Jira key) when reason is jira')
    : check(e.jira === null || e.jira === undefined, 'jira', 'must be null unless reason is jira')

const optionalDate = (v, path) => (isSet(v) ? check(isCalendarDate(v), path, 'must be YYYY-MM-DD') : [])

const fieldErrors = (e, seen) => [
  ...check(typeof e.id === 'string' && KNOWN_ID.test(e.id), 'id', 'must match K-dddd'),
  ...check(!seen.includes(e.id), 'id', 'duplicate id'),
  ...check(STATUSES.includes(e.status), 'status', `must be one of ${STATUSES.join(', ')}`),
  ...check(REASONS.includes(e.reason), 'reason', `must be one of ${REASONS.join(', ')}`),
  ...jiraErrors(e),
  ...noteErrors(e.note),
  ...check(isNonEmptyString(e.addedBy), 'addedBy', 'must be a non-empty string'),
  ...check(isCalendarDate(e.addedAt), 'addedAt', 'must be YYYY-MM-DD'),
  ...check(isCalendarDate(e.reviewBy), 'reviewBy', 'must be YYYY-MM-DD'),
  ...optionalDate(e.activatedAt, 'activatedAt'),
  ...optionalDate(e.retiredAt, 'retiredAt'),
  ...(isSet(e.activatedFrom) ? check(isNonEmptyString(e.activatedFrom), 'activatedFrom', 'must be a caseId') : []),
  ...check(e.source === undefined || isObject(e.source), 'source', 'must be an object'),
]

const entryErrors = (e, i, seen) => {
  if (!isObject(e)) return [`entries[${i}]: must be an object`]
  const unknown = Object.keys(e).filter((k) => !ENTRY_KEYS.includes(k)).map((k) => [k, 'unknown key'])
  const pairs = [...unknown, ...fieldErrors(e, seen), ...matchErrors(e.match, e.status)]
  return pairs.map(([path, message]) => `entries[${i}] (${e.id}).${path}: ${message}`)
}

/** @returns {{ ok: boolean, errors: string[] }} */
export const validateRegistry = (reg) => {
  if (!isObject(reg)) return { ok: false, errors: ['registry: must be an object'] }
  const errors = [
    ...(reg.apiVersion === REGISTRY_API_VERSION ? [] : [`apiVersion: must be ${REGISTRY_API_VERSION}`]),
    ...(Array.isArray(reg.entries)
      ? reg.entries.flatMap((e, i) => entryErrors(e, i, reg.entries.slice(0, i).map((x) => x?.id)))
      : ['entries: must be an array']),
  ]
  return { ok: errors.length === 0, errors }
}

const deepFreeze = (value) => {
  if (value === null || typeof value !== 'object') return value
  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}

const parse = (text) => {
  try {
    return { value: JSON.parse(text) }
  } catch (error) {
    return { error: `registry: not valid JSON (${error.message})` }
  }
}

// Each messageMatches regex is compiled once here; matching only runs the compiled objects.
const compileAll = (entries) =>
  Object.freeze(Object.fromEntries(entries.filter((e) => isNonEmptyString(e.match.messageMatches)).map((e) => [e.id, compileRegex(e.match.messageMatches)])))

/** @returns {{ ok, errors, registry: object|null, compiled: { [id]: RegExp } }} */
export const loadRegistry = (text) => {
  const parsed = parse(text)
  if (parsed.error) return { ok: false, errors: [parsed.error], registry: null, compiled: {} }
  const { ok, errors } = validateRegistry(parsed.value)
  if (!ok) return { ok, errors: errors.map((e) => `registry: ${e}`), registry: null, compiled: {} }
  const registry = deepFreeze(parsed.value)
  return { ok, errors, registry, compiled: compileAll(registry.entries) }
}

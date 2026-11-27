// Pure profile validation (SPEC-review-run "Profiles"). Runs before any I/O.
// Returns { ok, errors } with `path: message` entries; never throws.
// schedule: { at, days? } (SPEC-scheduler "Owner change 2026-11-19"): the default trigger time and,
// optionally, the default weekdays; the settings file overrides both. The 48 h fields are retired.
// schedule.model and schedule.tools (T24, ADR 0054): the scheduled sessions' pinned model and tool
// allow-lists, validated in ../schedule/sessionTools.mjs.
import { WEEKDAYS } from '../../../../../lib/schedule/settings.mjs'
import { FIX_MODES } from '../handoff/policy.mjs'
import { sessionConfigErrors } from '../schedule/sessionTools.mjs'

export const PROFILE_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
export const ADAPTERS = Object.freeze(['wdio-jenkins'])
export { FIX_MODES }
const MAX_FIXES_CAP = 3
const JIRA_TEXT_FIELDS = Object.freeze(['project', 'issueType', 'priority', 'assignee'])
const JIRA_LIST_FIELDS = Object.freeze(['components', 'labels'])
// A jira-cli custom field name: the configured field name lower-cased and hyphenated (its issue.fields.custom entry
// gives run.sh file the field id and datatype, file/jiraConfig.mjs).
const CUSTOM_NAME = /^[a-z0-9][a-z0-9-]*$/
const JIRA_SHAPE = '{ project, issueType, components, priority, assignee, labels, custom, buildNumber }'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isText = (v) => typeof v === 'string' && v.trim() !== ''
const isPositiveInt = (v) => Number.isInteger(v) && v > 0
const check = (ok, path, message) => (ok ? [] : [`${path}: ${message}`])

export const isProfileId = (id) => typeof id === 'string' && PROFILE_ID_PATTERN.test(id)

const isTimeZone = (tz) => {
  if (!isText(tz)) return false
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

const isHttpUrl = (v) => isText(v) && /^https?:\/\/[^\s/]+/.test(v)
const isRelativeInside = (p) => isText(p) && !p.startsWith('/') && !p.split('/').includes('..')
const isHomeOrAbsolute = (p) => isText(p) && (p.startsWith('/') || p.startsWith('~/'))
const isClock = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

const sourceErrors = (sources) => {
  if (!Array.isArray(sources) || sources.length === 0) return ['sources: must be a non-empty array']
  return sources.flatMap((s, i) => [
    ...check(s?.kind === 'jenkins-view', `sources[${i}].kind`, 'must be "jenkins-view"'),
    ...check(isText(s?.name), `sources[${i}].name`, 'must be a non-empty string'),
  ])
}

const legacyErrors = (history) => {
  if (history === undefined) return []
  const list = history?.legacyProfiles
  if (!isObject(history) || (list !== undefined && !Array.isArray(list))) return ['history.legacyProfiles: must be an array of { id, sources }']
  return (list ?? []).flatMap((l, i) => [
    ...check(isProfileId(l?.id), `history.legacyProfiles[${i}].id`, 'must be a valid profile id'),
    ...check(Array.isArray(l?.sources) && l.sources.length > 0 && l.sources.every(isText), `history.legacyProfiles[${i}].sources`, 'must be a non-empty array of view names'),
  ])
}

const identityErrors = (p, expectedId) => [
  ...check(p.pipeline === undefined || p.pipeline === p.id, 'pipeline', 'must equal the profile id when present'),
  ...legacyErrors(p.history),
  ...check(isProfileId(p.id) && p.id === expectedId, 'id', `must equal the profile file name "${expectedId}"`),
  ...check(isText(p.title), 'title', 'must be a non-empty string'),
  ...check(ADAPTERS.includes(p.adapter), 'adapter', `must be one of ${ADAPTERS.join(', ')}`),
  ...check(isTimeZone(p.timeZone), 'timeZone', 'must be an IANA time zone'),
  ...check(isText(p.ci) && /^[A-Za-z0-9_]+$/.test(p.ci), 'ci', 'must be a Jenkins instance label'),
]

const environmentErrors = (p) => [
  ...check(isHttpUrl(p.network?.proxy), 'network.proxy', 'must be an http(s) URL'),
  ...sourceErrors(p.sources),
  ...check(isText(p.testRepo?.path), 'testRepo.path', 'must be a path (may start with ~)'),
  ...check(isText(p.testRepo?.branch), 'testRepo.branch', 'must be a non-empty string'),
  ...check(isRelativeInside(p.testRepo?.specRoot), 'testRepo.specRoot', 'must be relative, without ..'),
  ...check(isHttpUrl(p.spectre?.baseUrl), 'spectre.baseUrl', 'must be an http(s) URL'),
  ...check(isRelativeInside(p.rulePack), 'rulePack', 'must be a relative path'),
]

const isWeekdayList = (days) =>
  Array.isArray(days) && days.length > 0 && days.every((d) => WEEKDAYS.includes(d)) && new Set(days).size === days.length
const RETIRED_SCHEDULE_FIELDS = Object.freeze(['everyHours', 'catchUpAfterHours'])

const scheduleErrors = (schedule) => [
  ...check(isClock(schedule?.at), 'schedule.at', 'must be HH:MM'),
  ...check(schedule?.roundDeadline === undefined || isClock(schedule.roundDeadline), 'schedule.roundDeadline', 'must be HH:MM (optional)'),
  ...check(schedule?.days === undefined || isWeekdayList(schedule.days), 'schedule.days', `must be distinct weekdays of ${WEEKDAYS.join(', ')} (optional)`),
  ...RETIRED_SCHEDULE_FIELDS.flatMap((f) => check(schedule?.[f] === undefined, `schedule.${f}`, 'is retired: the cadence is weekday slots (schedule-settings.jsonl)')),
  ...sessionConfigErrors(schedule),
]

// handoff (SPEC-actions "Switches", F4 "Jira fields"): the fix mode and cap; handoff.jira optional,
// every field optional (ai-discovered is added to the labels when missing, handoff/policy.mjs); custom is a
// flat { <jira-cli custom name>: <non-empty string> }, buildNumber one more such name (not also in custom).
const fixErrors = (fix) => [
  ...check(FIX_MODES.includes(fix?.mode), 'handoff.fix.mode', `must be one of ${FIX_MODES.join(', ')}`),
  ...check(fix?.maxPerRun === undefined || (Number.isInteger(fix.maxPerRun) && fix.maxPerRun >= 1 && fix.maxPerRun <= MAX_FIXES_CAP),
    'handoff.fix.maxPerRun', `must be an integer 1..${MAX_FIXES_CAP} (optional, default ${MAX_FIXES_CAP})`),
]

const isTextList = (v) => Array.isArray(v) && v.every(isText)
const isCustomName = (v) => typeof v === 'string' && CUSTOM_NAME.test(v)

const customErrors = (custom) => {
  if (custom === undefined) return []
  if (!isObject(custom)) return ['handoff.jira.custom: must be { <jira-cli custom field name>: <value> } when present']
  return Object.entries(custom).flatMap(([name, value]) => [
    ...check(isCustomName(name), `handoff.jira.custom.${name}`, 'must be a jira-cli custom field name (lower case, digits, -)'),
    ...check(isText(value), `handoff.jira.custom.${name}`, 'must be a non-empty string'),
  ])
}

const buildNumberErrors = ({ buildNumber, custom }) => {
  if (buildNumber === undefined) return []
  if (!isCustomName(buildNumber)) return ['handoff.jira.buildNumber: must be a jira-cli custom field name (lower case, digits, -) when present']
  return check(!(isObject(custom) && Object.hasOwn(custom, buildNumber)), 'handoff.jira.buildNumber', 'must not also be set in handoff.jira.custom')
}

const jiraErrors = (jira) => {
  if (jira === undefined) return []
  if (!isObject(jira)) return [`handoff.jira: must be ${JIRA_SHAPE} (each optional)`]
  return [
    ...JIRA_TEXT_FIELDS.flatMap((f) => check(jira[f] === undefined || isText(jira[f]), `handoff.jira.${f}`, 'must be a non-empty string when present')),
    ...JIRA_LIST_FIELDS.flatMap((f) => check(jira[f] === undefined || isTextList(jira[f]), `handoff.jira.${f}`, 'must be a list of non-empty strings when present')),
    ...customErrors(jira.custom),
    ...buildNumberErrors(jira),
  ]
}

// Clarified (2026-11-22, SPEC-hand-check "batches, not a cap"): maxCases is the hand-check batch size;
// batchSize is accepted as its alias (equal to maxCases when both are set).
const batchSizeErrors = ({ maxCases, batchSize } = {}) => {
  if (batchSize === undefined) return check(isPositiveInt(maxCases), 'handCheck.maxCases', 'must be a positive integer (the hand-check batch size)')
  if (!isPositiveInt(batchSize)) return ['handCheck.batchSize: must be a positive integer (alias of handCheck.maxCases)']
  return check(maxCases === undefined || maxCases === batchSize, 'handCheck.batchSize', 'must equal handCheck.maxCases when both are set')
}

// Owner change 2026-11-27: a hand check stops at the first attempt that reproduces the failure and
// otherwise tries again, up to handCheck.maxAttempts (default 1). The fixed `repeats` count is retired.
export const DEFAULT_MAX_ATTEMPTS = 1

/** The most hand-check attempts per case: handCheck.maxAttempts, default 1. */
export const handMaxAttempts = (profile) => profile?.handCheck?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS

const attemptsErrors = (hand = {}) => [
  ...check(hand.maxAttempts === undefined || isPositiveInt(hand.maxAttempts), 'handCheck.maxAttempts', 'must be a positive integer (optional, default 1)'),
  ...check(hand.repeats === undefined, 'handCheck.repeats', 'is retired: use handCheck.maxAttempts (stop at the first reproduction)'),
]

/** The hand-check batch size: handCheck.batchSize (alias) or handCheck.maxCases. */
export const handBatchSize = (profile) => profile.handCheck.batchSize ?? profile.handCheck.maxCases

const policyErrors = (p) => [
  ...fixErrors(p.handoff?.fix),
  ...jiraErrors(p.handoff?.jira),
  ...batchSizeErrors(p.handCheck),
  ...attemptsErrors(p.handCheck),
  ...check(typeof p.publish?.copy === 'boolean', 'publish.copy', 'must be a boolean'),
  ...check(p.publish?.dir === undefined || isHomeOrAbsolute(p.publish.dir), 'publish.dir', 'must be an absolute path or start with ~/ (optional)'),
  ...scheduleErrors(p.schedule),
]

export const validateProfile = (profile, expectedId) => {
  if (!isObject(profile)) return { ok: false, errors: ['profile: must be an object'] }
  const errors = [...identityErrors(profile, expectedId), ...environmentErrors(profile), ...policyErrors(profile)]
  return { ok: errors.length === 0, errors }
}

/** `~` or `~/…` → under `home`; anything else unchanged. */
export const expandHome = (path, home) => {
  if (path === '~') return home
  return path.startsWith('~/') ? `${home}${path.slice(1)}` : path
}

// Schedule settings per profile (SPEC-scheduler "Owner change 2026-11-19"). Pure.
//   settings  { enabled, days, at }: days are lowercase weekdays ('mon'..'sun'), distinct, and
//             non-empty when enabled; at is 'HH:MM' in the profile's time zone
//   line      one line of <data root>/output/automation-review/registry/schedule-settings.jsonl:
//             { profile, enabled, days, at, changedAt (ISO UTC), by ('cli' | 'scorecard') }
// The latest line of a profile (by changedAt; a tie goes to the later line) is in effect; no line =
// the default { enabled: true, days: [mon, wed, fri], at: profile.schedule.at }.
import { check, checkEnum, isIsoUtc, isObject, notAnObject, result } from '../qa-review/validate.mjs'
import { parseClock } from './plist.mjs'

export const WEEKDAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
export const DEFAULT_DAYS = Object.freeze(['mon', 'wed', 'fri'])
export const SETTINGS_BY = Object.freeze(['cli', 'scorecard'])
const PROFILE_ID = /^[a-z0-9][a-z0-9-]*$/

export const defaultSettings = (at) => ({ enabled: true, days: [...DEFAULT_DAYS], at })

export const sortDays = (days) => WEEKDAYS.filter((d) => days.includes(d))

const daysErrors = (days, enabled) => {
  if (!Array.isArray(days) || !days.every((d) => WEEKDAYS.includes(d))) return [`days: must be a list of ${WEEKDAYS.join(', ')}`]
  if (new Set(days).size !== days.length) return ['days: must not repeat a weekday']
  return check(!enabled || days.length > 0, 'days', 'must name at least one weekday when enabled')
}

const settingsErrors = (v) => [
  ...check(typeof v.enabled === 'boolean', 'enabled', 'must be a boolean'),
  ...daysErrors(v.days, v.enabled !== false),
  ...check(parseClock(v.at) !== null, 'at', 'must be HH:MM'),
]

/** @returns {{ ok: boolean, errors: string[] }} */
export const validateSettings = (v) => (isObject(v) ? result(settingsErrors(v)) : notAnObject('settings'))

/** @returns {{ ok: boolean, errors: string[] }} */
export const validateSettingsLine = (v) => {
  if (!isObject(v)) return notAnObject('settingsLine')
  return result([
    ...check(typeof v.profile === 'string' && PROFILE_ID.test(v.profile), 'profile', 'must be a profile id'),
    ...settingsErrors(v),
    ...check(isIsoUtc(v.changedAt), 'changedAt', 'must be an ISO-8601 UTC instant'),
    ...checkEnum(v.by, SETTINGS_BY, 'by'),
  ])
}

/** The lines of `profile`, oldest changedAt first (a stable sort: ties keep the file order). */
export const settingsHistory = (lines, profile) =>
  lines.filter((l) => l.profile === profile).toSorted((a, b) => Date.parse(a.changedAt) - Date.parse(b.changedAt))

/** The line in effect for `profile`, or null. */
export const latestLine = (lines, profile) => settingsHistory(lines, profile).at(-1) ?? null

export const settingsOf = (line) => ({ enabled: line.enabled, days: [...line.days], at: line.at })

/** The settings in effect for `profile`: its latest line, else `defaults`. */
export const latestSettings = (lines, profile, defaults) => {
  const line = latestLine(lines, profile)
  return line ? settingsOf(line) : settingsOf(defaults)
}

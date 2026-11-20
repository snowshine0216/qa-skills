// Pure helpers for `schedule status` and `schedule set`: the profile defaults, the next settings,
// the program note, the last schedule-log lines of a profile and its last fire (SPEC-scheduler F2).
import { validateScheduleLine } from '../../../../../lib/qa-review/scheduleLog.mjs'
import { DEFAULT_DAYS } from '../../../../../lib/schedule/settings.mjs'

export const LOG_TAIL = 3

/** The default settings of a profile: enabled, profile.schedule.days or Mon / Wed / Fri, at profile.schedule.at. */
export const profileDefaults = (profile) => ({ enabled: true, days: [...(profile.schedule.days ?? DEFAULT_DAYS)], at: profile.schedule.at })

/** The settings after `set` args { days, at, enabled } (null = unchanged). */
export const nextSettings = (current, { days, at, enabled }) => ({
  enabled: enabled ?? current.enabled, days: days ?? [...current.days], at: at ?? current.at,
})

export const programNote = (program, exists) =>
  (exists ? {} : { note: `scheduled.sh not found at ${program}: the Grok bot fires but cannot run a review until it exists` })

const parse = (text) => {
  try {
    const value = JSON.parse(text)
    return validateScheduleLine(value).ok ? { value } : { invalid: true }
  } catch {
    return { invalid: true }
  }
}

/** schedule-log.jsonl text (or null) → { lines: the last `n` valid lines of `profile`, invalid: count }. */
export const tailScheduleLog = (text, profile, n = LOG_TAIL) => {
  const parsed = (text ?? '').split('\n').filter((l) => l.trim() !== '').map(parse)
  const mine = parsed.filter((p) => p.value?.profile === profile).map((p) => p.value)
  return { lines: mine.slice(-n), invalid: parsed.filter((p) => p.invalid).length }
}

const fireOf = (line, source) => ({
  at: line.startedAt, source, trigger: line.trigger ?? null, state: line.state,
  ...(line.reason ? { reason: line.reason } : {}), session: line.session, runId: line.runId,
})

/** The last fire of a profile: the newer, by startedAt, of its last schedule-log line and its last fire-log line (either may be null). */
export const lastFire = (logged, quiet) => {
  if (!logged && !quiet) return null
  if (!quiet) return fireOf(logged, 'schedule-log')
  if (!logged) return fireOf(quiet, 'fires')
  return Date.parse(quiet.startedAt) > Date.parse(logged.startedAt) ? fireOf(quiet, 'fires') : fireOf(logged, 'schedule-log')
}

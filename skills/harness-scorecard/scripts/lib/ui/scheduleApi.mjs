// The Schedule panel's server side, pure (SPEC-scheduler "Owner change 2026-11-19"): the row shown
// per profile (from `schedule status`), the POST body check (lib/schedule/settings.mjs validators)
// and the automation-review CLI argv. Local paths stay out of the row: a LAN viewer reads it.
import { sortDays, validateSettings } from '../../../../../lib/schedule/settings.mjs'

/** `schedule status` body → { profile, timeZone, settings, settingsFrom, installed, loaded, scheduledShPresent, nextSlot, lastLines } | { profile, error, errors? } */
export const scheduleRow = (body, profile = body?.profile) => {
  if (body?.exitCode !== 0) return { profile, error: body?.error ?? 'SCHEDULE_STATUS_FAILED', ...(body?.errors ? { errors: body.errors } : {}) }
  return {
    profile: body.profile, timeZone: body.timeZone, settings: body.settings, settingsFrom: body.settingsFrom,
    installed: body.agent.installed, loaded: body.agent.loaded, scheduledShPresent: body.agent.programExists,
    nextSlot: body.nextSlot, lastLines: body.scheduleLog.lines,
  }
}

const invalid = (errors) => ({ ok: false, status: 400, error: 'INVALID_SETTINGS', errors })

/** POST body { profile, enabled, days, at } → { ok: true, profile, settings } | { ok: false, status: 400 | 404, error, errors? } */
export const checkScheduleBody = (body, profiles) => {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return invalid(['body: must be an object'])
  if (typeof body.profile !== 'string') return invalid(['profile: must be a profile name'])
  if (!profiles.includes(body.profile)) return { ok: false, status: 404, error: 'UNKNOWN_PROFILE' }
  const settings = { enabled: body.enabled, days: body.days, at: body.at }
  const checked = validateSettings(settings)
  if (!checked.ok) return invalid([...checked.errors])
  return { ok: true, profile: body.profile, settings: { ...settings, days: sortDays(settings.days) } }
}

export const statusArgv = (profile) => ['status', '--profile', profile]

// The CLI takes no empty --days: off with no weekday keeps the earlier days (they do nothing while off).
export const setArgv = (profile, { enabled, days, at }) => [
  'set', '--profile', profile, enabled ? '--enable' : '--disable', '--at', at,
  ...(days.length > 0 ? ['--days', days.join(',')] : []), '--by', 'scorecard',
]

const CLI_STATUS = Object.freeze({ USAGE: 400, INVALID_SETTINGS: 400, UNKNOWN_PROFILE: 404 })

/** A failed CLI body → the HTTP status for it. */
export const cliErrorStatus = (body) => CLI_STATUS[body?.error] ?? 500

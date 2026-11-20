// `schedule status|set|due --profile <p>` (SPEC-scheduler "Owner change 2026-11-19", "F2"; `due` is the
// gate scheduled.sh asks, T24, scheduleDue.mjs). The automation-review Grok bot fires scheduled.sh
// <profile> --trigger grok-bot hourly (scheduled/grok-bot.md); weekdays, time and on/off live in
// schedule-settings.jsonl, so `set` writes nothing else. I/O edge: the settings file, the schedule log,
// the profile's fire log. The clock and the scheduled.sh path are injected for tests.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { scheduleFiresPath, scheduleLogPath } from '../../../../../lib/qa-review/dataRoot.mjs'
import { latestLine, latestSettings, validateSettings } from '../../../../../lib/schedule/settings.mjs'
import { appendSettingsLine, readSettingsLines } from '../../../../../lib/schedule/settingsIo.mjs'
import { latestSlotAtOrBefore, nextSlotAfter } from '../../../../../lib/schedule/slots.mjs'
import { loadProfile, schedulerProfilesDir } from '../runstate/loadProfile.mjs'
import { lastFire, nextSettings, profileDefaults, programNote, tailScheduleLog } from '../schedule/scheduleView.mjs'
import { parseScheduleArgs, SCHEDULE_USAGE } from './scheduleArgs.mjs'
import { scheduleDue } from './scheduleDue.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const SCHEDULED_SH = join(HERE, '..', '..', 'scheduled.sh')
/** What fires scheduled runs (SPEC-scheduler F2). */
export const SCHEDULE_TRIGGER = 'grok-bot'

const defaults = (deps) => ({ env: process.env, now: () => new Date(), program: SCHEDULED_SH, profilesDir: schedulerProfilesDir(deps.env ?? process.env), ...deps })

const isoSeconds = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z')
const readOrNull = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null)

// The profile, the data root and the settings file, or an error body.
const context = async (args, d) => {
  const loaded = await loadProfile(args.profile, d.profilesDir)
  if (!loaded.ok) return { error: { exitCode: 1, command: 'schedule', error: loaded.error, errors: loaded.errors } }
  const dataRoot = resolveMainRepoRoot({ cwd: HERE, env: d.env })
  const read = await readSettingsLines(dataRoot)
  if (!read.ok) return { error: { exitCode: 1, command: 'schedule', error: 'INVALID_SCHEDULE_SETTINGS', path: read.path, errors: read.errors } }
  const profile = loaded.profile
  return { profile, dataRoot, lines: read.lines, settings: latestSettings(read.lines, profile.id, profileDefaults(profile)) }
}

const settingsFrom = (c) => {
  const line = latestLine(c.lines, c.profile.id)
  return line ? { changedAt: line.changedAt, by: line.by } : 'default'
}

const status = (c, d) => {
  const now = d.now()
  const programExists = existsSync(d.program)
  const log = tailScheduleLog(readOrNull(scheduleLogPath(c.dataRoot)), c.profile.id)
  const quiet = tailScheduleLog(readOrNull(scheduleFiresPath(c.dataRoot, c.profile.id)), c.profile.id, 1).lines[0] ?? null
  const { note } = programNote(d.program, programExists)
  return {
    exitCode: 0, command: 'schedule status', profile: c.profile.id, timeZone: c.profile.timeZone,
    settings: c.settings, settingsFrom: settingsFrom(c),
    trigger: SCHEDULE_TRIGGER, lastFire: lastFire(log.lines.at(-1) ?? null, quiet), program: d.program, programExists,
    latestSlot: latestSlotAtOrBefore(c.settings, c.profile.timeZone, now.getTime()),
    nextSlot: nextSlotAfter(c.settings, c.profile.timeZone, now.getTime()),
    scheduleLog: { path: scheduleLogPath(c.dataRoot), ...log },
    ...(note ? { note } : {}),
  }
}

const set = async (c, d, args) => {
  const settings = nextSettings(c.settings, args)
  const checked = validateSettings(settings)
  if (!checked.ok) return { exitCode: 1, command: 'schedule set', profile: c.profile.id, error: 'INVALID_SETTINGS', errors: [...checked.errors] }
  const line = { profile: c.profile.id, ...settings, changedAt: isoSeconds(d.now()), by: args.by ?? 'cli' }
  const written = await appendSettingsLine(c.dataRoot, line)
  if (!written.ok) return { exitCode: 1, command: 'schedule set', profile: c.profile.id, error: 'INVALID_SETTINGS', errors: written.errors }
  return { exitCode: 0, command: 'schedule set', profile: c.profile.id, settings, line, path: written.path }
}

const ACTIONS = Object.freeze({ status, set, due: scheduleDue })

export const scheduleCommand = async (argv, deps = {}) => {
  const parsed = parseScheduleArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'schedule', error: 'USAGE', errors: parsed.errors, usage: SCHEDULE_USAGE }
  const d = defaults(deps)
  const c = await context(parsed.args, d)
  if (c.error) return c.error
  return ACTIONS[parsed.args.action](c, d, parsed.args)
}

// `schedule install|status|uninstall|set|due --profile <p>` (SPEC-scheduler "Install", "Owner change
// 2026-11-19"; `due` is the gate scheduled.sh asks, T24, scheduleDue.mjs). One LaunchAgent per profile fires daily at the settings time and runs scheduled.sh
// <profile> (T24); weekdays and on/off live in schedule-settings.jsonl, so only a new time rewrites
// and reloads the plist. I/O edge: the settings file, the schedule log, the plist (agent.mjs).
// launchctl, home, uid, the clock and the scheduled.sh path are injected for tests.
import { existsSync, readFileSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { scheduleLogPath } from '../../../../../lib/qa-review/dataRoot.mjs'
import { latestLine, latestSettings, validateSettings } from '../../../../../lib/schedule/settings.mjs'
import { appendSettingsLine, readSettingsLines } from '../../../../../lib/schedule/settingsIo.mjs'
import { latestSlotAtOrBefore, nextSlotAfter } from '../../../../../lib/schedule/slots.mjs'
import { loadProfile, PROFILES_DIR } from '../runstate/loadProfile.mjs'
import { agentState, installAgent, isInstalled, realLaunchctl, uninstallAgent } from '../schedule/agent.mjs'
import { nextSettings, profileDefaults, programNote, tailScheduleLog } from '../schedule/scheduleView.mjs'
import { parseScheduleArgs, SCHEDULE_USAGE } from './scheduleArgs.mjs'
import { scheduleDue } from './scheduleDue.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const SCHEDULED_SH = join(HERE, '..', '..', 'scheduled.sh')

const defaults = (deps) => ({
  env: process.env, home: homedir(), uid: userInfo().uid, launchctl: realLaunchctl, now: () => new Date(),
  program: SCHEDULED_SH, profilesDir: PROFILES_DIR, ...deps,
})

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

const programInfo = (d) => {
  const exists = existsSync(d.program)
  return { program: d.program, programExists: exists, ...programNote(d.program, exists) }
}

const install = (c, d, command) => {
  const out = installAgent({ profile: c.profile.id, at: c.settings.at, dataRoot: c.dataRoot, program: d.program }, d)
  const head = { command, profile: c.profile.id }
  if (!out.ok) return { exitCode: 2, ...head, error: out.error, detail: out.detail, plist: out.plist }
  const { ok: _ok, ...agent } = out
  return { exitCode: 0, ...head, installed: true, ...agent, at: c.settings.at, ...programInfo(d) }
}

const uninstall = (c, d) => ({ exitCode: 0, command: 'schedule uninstall', profile: c.profile.id, installed: false, ...uninstallAgent(c.profile.id, d) })

const settingsFrom = (c) => {
  const line = latestLine(c.lines, c.profile.id)
  return line ? { changedAt: line.changedAt, by: line.by } : 'default'
}

const status = (c, d) => {
  const now = d.now()
  const { note, ...program } = programInfo(d)
  const log = tailScheduleLog(readOrNull(scheduleLogPath(c.dataRoot)), c.profile.id)
  return {
    exitCode: 0, command: 'schedule status', profile: c.profile.id, timeZone: c.profile.timeZone,
    settings: c.settings, settingsFrom: settingsFrom(c),
    agent: { ...agentState(c.profile.id, d), ...program },
    latestSlot: latestSlotAtOrBefore(c.settings, c.profile.timeZone, now.getTime()),
    nextSlot: nextSlotAfter(c.settings, c.profile.timeZone, now.getTime()),
    scheduleLog: { path: scheduleLogPath(c.dataRoot), ...log },
    ...(note ? { note } : {}),
  }
}

// A new time with the agent installed rewrites + reloads the plist through the same install code.
const reload = (c, d, settings) => {
  if (settings.at === c.settings.at || !isInstalled(c.profile.id, d.home)) return { reloaded: false }
  const out = install({ ...c, settings }, d, 'schedule set')
  return out.exitCode === 0 ? { reloaded: true } : { reloaded: false, exitCode: out.exitCode, error: out.error, detail: out.detail }
}

const set = async (c, d, args) => {
  const settings = nextSettings(c.settings, args)
  const checked = validateSettings(settings)
  if (!checked.ok) return { exitCode: 1, command: 'schedule set', profile: c.profile.id, error: 'INVALID_SETTINGS', errors: [...checked.errors] }
  const line = { profile: c.profile.id, ...settings, changedAt: isoSeconds(d.now()), by: args.by ?? 'cli' }
  const written = await appendSettingsLine(c.dataRoot, line)
  if (!written.ok) return { exitCode: 1, command: 'schedule set', profile: c.profile.id, error: 'INVALID_SETTINGS', errors: written.errors }
  return { exitCode: 0, command: 'schedule set', profile: c.profile.id, settings, line, path: written.path, ...reload(c, d, settings) }
}

const ACTIONS = Object.freeze({ install: (c, d) => install(c, d, 'schedule install'), uninstall, status, set, due: scheduleDue })

export const scheduleCommand = async (argv, deps = {}) => {
  const parsed = parseScheduleArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'schedule', error: 'USAGE', errors: parsed.errors, usage: SCHEDULE_USAGE }
  const d = defaults(deps)
  const c = await context(parsed.args, d)
  if (c.error) return c.error
  return ACTIONS[parsed.args.action](c, d, parsed.args)
}

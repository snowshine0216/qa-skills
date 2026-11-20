// Pure argv parsing for `schedule` (SPEC-scheduler "Owner change 2026-11-19"; F2 removed install /
// uninstall: the automation-review Grok bot triggers scheduled.sh, nothing is installed):
//   schedule status --profile <id>
//   schedule set --profile <id> [--days mon,wed,fri] [--at HH:MM] [--enable|--disable] [--by cli|scorecard]
//   schedule due --profile <id> [--force]     (T24: the gate scheduled.sh asks, read-only JSON)
// --by names who changed the settings (default cli; the scorecard server passes --by scorecard).
import { parseClock } from '../../../../../lib/schedule/plist.mjs'
import { SETTINGS_BY, WEEKDAYS, sortDays } from '../../../../../lib/schedule/settings.mjs'

export const SCHEDULE_USAGE = 'run.sh schedule status --profile <id> | schedule set --profile <id> [--days mon,wed,fri] [--at HH:MM] [--enable|--disable] [--by cli|scorecard] | schedule due --profile <id> [--force]'
const ACTIONS = Object.freeze(['status', 'set', 'due'])
const VALUES = Object.freeze({ '--profile': 'profile', '--days': 'days', '--at': 'at', '--by': 'by' })
const FLAGS = Object.freeze({ '--enable': true, '--disable': false })
const FORCE = '--force'

const addError = (state, message) => ({ ...state, errors: [...state.errors, message] })

const step = (argv, i, state) => {
  const arg = argv[i]
  if (arg === FORCE) return { next: i + 1, state: { ...state, force: true } }
  if (arg in FLAGS) return { next: i + 1, state: { ...state, flags: [...state.flags, arg] } }
  const key = VALUES[arg]
  if (!key) return { next: i + 1, state: addError(state, `unknown argument ${arg}`) }
  const value = argv[i + 1]
  if (value === undefined || value === '' || value.startsWith('--')) return { next: i + (value === '' ? 2 : 1), state: addError(state, `${arg} needs a value`) }
  return { next: i + 2, state: { ...state, values: { ...state.values, [key]: value } } }
}

const walk = (argv, state, i = 0) => {
  if (i >= argv.length) return state
  const { next, state: s } = step(argv, i, state)
  return walk(argv, s, next)
}

const daysOf = (text) => {
  const days = text.split(',').map((d) => d.trim())
  const unknown = days.filter((d) => !WEEKDAYS.includes(d))
  if (unknown.length > 0) return { error: `--days: ${unknown[0]} is not a weekday (${WEEKDAYS.join(', ')})` }
  const repeated = days.find((d, i) => days.indexOf(d) !== i)
  return repeated ? { error: `--days: ${repeated} is repeated` } : { days: sortDays(days) }
}

const setErrors = (values, flags) => [
  ...(values.days === undefined && values.at === undefined && flags.length === 0 ? ['set needs --days, --at, --enable or --disable'] : []),
  ...(new Set(flags).size > 1 ? ['--enable and --disable cannot both be given'] : []),
  ...(values.days !== undefined && daysOf(values.days).error ? [daysOf(values.days).error] : []),
  ...(values.at !== undefined && parseClock(values.at) === null ? ['--at must be HH:MM'] : []),
  ...(values.by !== undefined && !SETTINGS_BY.includes(values.by) ? [`--by must be ${SETTINGS_BY.join(' or ')}`] : []),
]

const forceErrors = (action, force) => (force && action !== 'due' ? [`--force is only for due (not ${action})`] : [])

const otherErrors = (action, values, flags) => [
  ...(values.days !== undefined ? ['--days is only for set'] : []),
  ...(values.at !== undefined ? ['--at is only for set'] : []),
  ...(values.by !== undefined ? ['--by is only for set'] : []),
  ...(flags.length > 0 ? ['--enable / --disable are only for set'] : []),
].map((e) => `${e} (not ${action})`)

const actionErrors = (action, s) => {
  if (action === undefined) return ['schedule needs an action: status, set or due']
  if (!ACTIONS.includes(action)) return [`unknown action ${action}`]
  const missing = s.values.profile === undefined && !s.errors.some((e) => e.startsWith('--profile')) ? ['--profile is required'] : []
  return [...missing, ...forceErrors(action, s.force), ...(action === 'set' ? setErrors(s.values, s.flags) : otherErrors(action, s.values, s.flags))]
}

/** @returns {{ ok: true, args: { action, profile, days, at, enabled, by, force } } | { ok: false, errors: string[] }} */
export const parseScheduleArgs = (argv) => {
  const [action, ...rest] = argv
  const empty = { values: {}, flags: [], errors: [], force: false }
  const s = ACTIONS.includes(action) ? walk(rest, empty) : empty
  const errors = [...s.errors, ...actionErrors(action, s)]
  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    args: {
      action, profile: s.values.profile, days: s.values.days === undefined ? null : daysOf(s.values.days).days,
      at: s.values.at ?? null, enabled: s.flags.length > 0 ? FLAGS[s.flags[0]] : null, by: s.values.by ?? 'cli', force: s.force,
    },
  }
}

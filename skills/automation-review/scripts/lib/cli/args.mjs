// Pure argv parsing for `run --profile <id> [--date YYYY-MM-DD] [--dry-run]`.
import { isCalendarDate } from '../../../../../lib/qa-review/ids.mjs'

export const RUN_USAGE = 'run.sh run --profile <id> [--date YYYY-MM-DD] [--dry-run]'

const VALUE_FLAGS = Object.freeze({ '--profile': 'profile', '--date': 'date' })

const step = (state, argv, i) => {
  const arg = argv[i]
  if (arg === '--dry-run') return { state: { ...state, dryRun: true }, next: i + 1 }
  const key = VALUE_FLAGS[arg]
  if (!key) return { state: { ...state, errors: [...state.errors, `unknown argument ${arg}`] }, next: i + 1 }
  const value = argv[i + 1]
  if (value === undefined || value.startsWith('--')) {
    return { state: { ...state, errors: [...state.errors, `${arg} needs a value`] }, next: i + 1 }
  }
  return { state: { ...state, [key]: value }, next: i + 2 }
}

const walk = (argv, state = { profile: null, date: null, dryRun: false, errors: [] }, i = 0) => {
  if (i >= argv.length) return state
  const { state: next, next: j } = step(state, argv, i)
  return walk(argv, next, j)
}

const finalErrors = (s) => [
  ...s.errors,
  ...(s.profile === null && !s.errors.some((e) => e.startsWith('--profile')) ? ['--profile is required'] : []),
  ...(s.date !== null && !isCalendarDate(s.date) ? ['--date must be YYYY-MM-DD (a real calendar date)'] : []),
]

/** @returns {{ ok: true, args: { profile, date, dryRun } } | { ok: false, errors: string[] }} */
export const parseRunArgs = (argv) => {
  const s = walk(argv)
  const errors = finalErrors(s)
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, args: { profile: s.profile, date: s.date, dryRun: s.dryRun } }
}

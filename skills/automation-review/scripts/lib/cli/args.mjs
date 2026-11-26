// Pure argv parsing for `run --profile <id> [--date YYYY-MM-DD] [--platform-version <v>] [--allow-pending] [--dry-run] [--no-judge]`
// and `resume --run <dir> [--finalize]`.
import { isCalendarDate } from '../../../../../lib/qa-review/ids.mjs'

// A manual run never waits: it reviews the round's finished failing builds and lists the pending jobs.
// --allow-pending matters only to the scheduled gate (schedule due), which skips a pending round before the
// profile's schedule.roundDeadline; a run accepts it so the gate's command line and a manual one are the same.
export const RUN_USAGE = 'run.sh run --profile <id> [--date YYYY-MM-DD] [--platform-version <v>] [--allow-pending] [--dry-run] [--no-judge]'
export const RESUME_USAGE = 'run.sh resume --run <run folder> [--finalize]'

const RUN_SPEC = Object.freeze({
  values: Object.freeze({ '--profile': 'profile', '--date': 'date', '--platform-version': 'platformVersion' }),
  flags: Object.freeze({ '--dry-run': 'dryRun', '--no-judge': 'noJudge', '--allow-pending': 'allowPending' }),
})
const RESUME_SPEC = Object.freeze({ values: Object.freeze({ '--run': 'run' }), flags: Object.freeze({ '--finalize': 'finalize' }) })

const step = (spec, state, argv, i) => {
  const arg = argv[i]
  const flag = spec.flags[arg]
  if (flag) return { state: { ...state, [flag]: true }, next: i + 1 }
  const key = spec.values[arg]
  if (!key) return { state: { ...state, errors: [...state.errors, `unknown argument ${arg}`] }, next: i + 1 }
  const value = argv[i + 1]
  if (value === undefined || value.startsWith('--')) {
    return { state: { ...state, errors: [...state.errors, `${arg} needs a value`] }, next: i + 1 }
  }
  return { state: { ...state, [key]: value }, next: i + 2 }
}

const walk = (spec, argv, state, i = 0) => {
  if (i >= argv.length) return state
  const { state: next, next: j } = step(spec, state, argv, i)
  return walk(spec, argv, next, j)
}

const required = (s, flag, key) =>
  (s[key] === null && !s.errors.some((e) => e.startsWith(flag)) ? [`${flag} is required`] : [])

const runErrors = (s) => [
  ...s.errors,
  ...required(s, '--profile', 'profile'),
  ...(s.date !== null && !isCalendarDate(s.date) ? ['--date must be YYYY-MM-DD (a real calendar date)'] : []),
]

/** @returns {{ ok: true, args: { profile, date, platformVersion, allowPending, dryRun, noJudge } } | { ok: false, errors: string[] }} */
export const parseRunArgs = (argv) => {
  const s = walk(RUN_SPEC, argv, { profile: null, date: null, platformVersion: null, allowPending: false, dryRun: false, noJudge: false, errors: [] })
  const errors = runErrors(s)
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, args: { profile: s.profile, date: s.date, platformVersion: s.platformVersion, allowPending: s.allowPending, dryRun: s.dryRun, noJudge: s.noJudge } }
}

/** @returns {{ ok: true, args: { run, finalize } } | { ok: false, errors: string[] }} */
export const parseResumeArgs = (argv) => {
  const s = walk(RESUME_SPEC, argv, { run: null, finalize: false, errors: [] })
  const errors = [...s.errors, ...required(s, '--run', 'run')]
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, args: { run: s.run, finalize: s.finalize } }
}

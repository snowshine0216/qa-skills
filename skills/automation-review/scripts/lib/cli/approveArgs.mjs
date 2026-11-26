// Pure argv parsing for the owner-gate verbs (SPEC-handoff):
//   approve --run <dir> --case <caseId> --for diagnose|jira|hand-action|fix --note "<owner words>" [--cluster]
//   handoff status --run <dir>
import { APPROVAL_FOR } from '../../../../../lib/qa-review/index.mjs'

export const APPROVE_USAGE = 'run.sh approve --run <run folder> --case <caseId> --for diagnose|jira|hand-action|fix --note "<owner words>" [--cluster] [--minutes N]'
export const HANDOFF_USAGE = 'run.sh handoff status --run <run folder>'

// A value may start with "--" only for --note (free text, the owner's own words). Shared with outcomeArgs.
export const walk = (spec, argv, state, i = 0) => {
  if (i >= argv.length) return state
  const arg = argv[i]
  if (spec.flags[arg]) return walk(spec, argv, { ...state, args: { ...state.args, [spec.flags[arg]]: true } }, i + 1)
  const key = spec.values[arg]
  if (!key) return walk(spec, argv, { ...state, errors: [...state.errors, `unknown argument ${arg}`] }, i + 1)
  const value = argv[i + 1]
  if (value === undefined || (value.startsWith('--') && arg !== '--note')) {
    return walk(spec, argv, { ...state, errors: [...state.errors, `${arg} needs a value`] }, i + 1)
  }
  return walk(spec, argv, { ...state, args: { ...state.args, [key]: value } }, i + 2)
}

export const requiredErrors = (spec, args) => Object.entries(spec.values)
  .filter(([, key]) => spec.required.includes(key) && args[key] === null)
  .map(([flag]) => `${flag} is required`)

const APPROVE_SPEC = Object.freeze({
  values: { '--run': 'run', '--case': 'case', '--for': 'for', '--note': 'note', '--minutes': 'minutes' },
  flags: { '--cluster': 'cluster' },
  required: ['run', 'case', 'for', 'note'],
})

/** Pure: --minutes is the person-minutes this call cost (a non-negative number), recorded for the metrics. */
export const minutesErrors = (m) => (m === null || (/^\d+(\.\d+)?$/.test(m) && Number(m) <= 100000) ? [] : ['--minutes must be a non-negative number'])
export const minutesOf = (m) => (m === null ? 0 : Number(m))

const approveValueErrors = (a) => [
  ...(a.for !== null && !APPROVAL_FOR.includes(a.for) ? ['--for must be diagnose, jira, hand-action or fix'] : []),
  ...(a.note !== null && a.note.trim() === '' ? ["--note must be the owner's own words (not empty)"] : []),
  ...minutesErrors(a.minutes),
]

/** @returns {{ ok: true, args: { run, case, for, note, cluster } } | { ok: false, errors }} */
export const parseApproveArgs = (argv) => {
  const init = { run: null, case: null, for: null, note: null, cluster: false, minutes: null }
  const s = walk(APPROVE_SPEC, argv, { args: init, errors: [] })
  const errors = [...s.errors, ...requiredErrors(APPROVE_SPEC, s.args), ...approveValueErrors(s.args)]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, args: s.args }
}

const STATUS_SPEC = Object.freeze({ values: { '--run': 'run' }, flags: {}, required: ['run'] })

/** @returns {{ ok: true, verb: 'status', args: { run } } | { ok: false, errors }} */
export const parseHandoffArgs = (argv) => {
  const [verb, ...rest] = argv
  if (verb === undefined) return { ok: false, errors: ['handoff needs a verb: status'] }
  if (verb !== 'status') return { ok: false, errors: [`unknown handoff verb ${verb} (status only)`] }
  const s = walk(STATUS_SPEC, rest, { args: { run: null }, errors: [] })
  const errors = [...s.errors, ...requiredErrors(STATUS_SPEC, s.args)]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, verb, args: s.args }
}

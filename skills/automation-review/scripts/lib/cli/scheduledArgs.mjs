// Pure argv parsing for the scheduled.sh helper (scripts/scheduled.mjs, T24):
//   session --profile <p> --session A --open-run <run folder|none>
//   session --profile <p> --session B --run-dir <run folder>
//   session --profile <p> --session C --due <due.json>   (file: the ready cases of the pre-session due.json, as finish-file)
//   session --profile <p> --session D --case <caseId>   (fix: one case of schedule due's fixReady)
//   log --profile <p> --session A|B|C|D|none --started-at <iso> --ended-at <iso> --exit-code <n|null>
//       [--reason <words>] [--skip] [--before-run-id <id>] [--open-run-id <id>] [--trigger grok-bot|terminal]
//   field <dot.path>...           (JSON on stdin)
//   prepare-fix --profile <p> --case <caseId>                                   (before session D: the worktree)
//   finish-fix --profile <p> --case <caseId> --started-at <iso> --session-exit <n|timeout>   (after session D)
//   settle-fix --profile <p> --case <caseId> --started-at <iso> --reason <words>  (after a killed fix chain)
//   finish-file --profile <p> --due <due.json> --started-at <iso> --session-exit <n|timeout>  (after session C)

const VALUES = Object.freeze(['--profile', '--session', '--open-run', '--run-dir', '--case', '--due', '--session-exit', '--started-at', '--ended-at', '--exit-code', '--reason', '--before-run-id', '--open-run-id', '--trigger'])
export const TRIGGERS = Object.freeze(['grok-bot', 'terminal'])
const SWITCHES = Object.freeze(['--skip'])
const camel = (flag) => flag.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())

const walk = (argv, state, i = 0) => {
  if (i >= argv.length) return state
  const arg = argv[i]
  if (SWITCHES.includes(arg)) return walk(argv, { ...state, values: { ...state.values, [camel(arg)]: true } }, i + 1)
  if (!VALUES.includes(arg)) return walk(argv, { ...state, errors: [...state.errors, `unknown argument ${arg}`] }, i + 1)
  const value = argv[i + 1]
  if (value === undefined || value.startsWith('--')) return walk(argv, { ...state, errors: [...state.errors, `${arg} needs a value`] }, i + 1)
  return walk(argv, { ...state, values: { ...state.values, [camel(arg)]: value } }, i + 2)
}

const need = (values, keys) => keys.filter((k) => values[k] === undefined).map((k) => `--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)} is required`)

const SESSION_TARGET = Object.freeze({ A: 'openRun', B: 'runDir', C: 'due', D: 'case' })
const TARGET_FLAGS = Object.freeze([['openRun', '--open-run'], ['runDir', '--run-dir'], ['case', '--case'], ['due', '--due']])
const notFor = (v) => TARGET_FLAGS.filter(([key]) => key !== SESSION_TARGET[v.session] && v[key] !== undefined)
  .map(([, flag]) => `${flag} does not apply to session ${v.session}`)

const sessionErrors = (v) => {
  if (!Object.hasOwn(SESSION_TARGET, v.session ?? '')) return ['--session must be A, B, C or D']
  const target = SESSION_TARGET[v.session]
  return [...need(v, ['profile', target]), ...(['C', 'D'].includes(v.session) ? notFor(v) : [])]
}

const exitCodeOf = (text) => (text === 'null' ? null : /^-?\d+$/.test(text ?? '') ? Number(text) : undefined)

const logErrors = (v) => [
  ...need(v, ['profile', 'session', 'startedAt', 'endedAt', 'exitCode']),
  ...(v.session !== undefined && !['A', 'B', 'C', 'D', 'none'].includes(v.session) ? ['--session must be A, B, C, D or none'] : []),
  ...(v.exitCode !== undefined && exitCodeOf(v.exitCode) === undefined ? ['--exit-code must be an integer or null'] : []),
  ...(v.trigger !== undefined && !TRIGGERS.includes(v.trigger) ? [`--trigger must be ${TRIGGERS.join(' or ')}`] : []),
]

const SESSION_EXIT = /^(?:-?\d+|timeout)$/
const exitErrors = (v) => (v.sessionExit !== undefined && !SESSION_EXIT.test(v.sessionExit) ? ['--session-exit must be an exit code or timeout'] : [])

const CHAIN_VERBS = Object.freeze({
  'prepare-fix': (v) => need(v, ['profile', 'case']),
  'finish-fix': (v) => [...need(v, ['profile', 'case', 'startedAt', 'sessionExit']), ...exitErrors(v)],
  'settle-fix': (v) => need(v, ['profile', 'case', 'startedAt', 'reason']),
  'finish-file': (v) => [...need(v, ['profile', 'due', 'startedAt', 'sessionExit']), ...exitErrors(v)],
})
const VERB_ERRORS = Object.freeze({ session: sessionErrors, log: logErrors, ...CHAIN_VERBS })

/** @returns {{ ok: true, verb, args } | { ok: false, errors: string[] }} */
export const parseScheduledArgs = (argv) => {
  const [verb, ...rest] = argv
  if (verb === 'field') return rest.length > 0 ? { ok: true, verb, args: { paths: rest } } : { ok: false, errors: ['field needs at least one dot path'] }
  if (!Object.hasOwn(VERB_ERRORS, verb ?? '')) return { ok: false, errors: [`unknown verb ${verb ?? '(none)'}: session, log, field, ${Object.keys(CHAIN_VERBS).join(', ')}`] }
  const s = walk(rest, { values: {}, errors: [] })
  const errors = [...s.errors, ...VERB_ERRORS[verb](s.values)]
  if (errors.length > 0) return { ok: false, errors }
  const args = verb === 'log' ? { ...s.values, exitCode: exitCodeOf(s.values.exitCode), skip: s.values.skip === true, trigger: s.values.trigger ?? 'terminal' } : s.values
  return { ok: true, verb, args }
}

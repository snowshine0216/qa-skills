// Pure argv parsing for the scheduled.sh helper (scripts/scheduled.mjs, T24):
//   session --profile <p> --session A --open-run <run folder|none>
//   session --profile <p> --session B --run-dir <run folder>
//   session --profile <p> --session C             (file: the ready cases come from schedule due's fileReady)
//   log --profile <p> --session A|B|C|none --started-at <iso> --ended-at <iso> --exit-code <n|null>
//       [--reason <words>] [--skip] [--before-run-id <id>] [--open-run-id <id>] [--trigger grok-bot|terminal]
//   field <dot.path>...           (JSON on stdin)

const VALUES = Object.freeze(['--profile', '--session', '--open-run', '--run-dir', '--started-at', '--ended-at', '--exit-code', '--reason', '--before-run-id', '--open-run-id', '--trigger'])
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

const SESSION_TARGET = Object.freeze({ A: 'openRun', B: 'runDir', C: null })
const notFor = (v) => [['openRun', '--open-run'], ['runDir', '--run-dir']]
  .filter(([key]) => v[key] !== undefined).map(([, flag]) => `${flag} does not apply to session C`)

const sessionErrors = (v) => {
  if (!Object.hasOwn(SESSION_TARGET, v.session ?? '')) return ['--session must be A, B or C']
  if (v.session === 'C') return [...need(v, ['profile']), ...notFor(v)]
  return need(v, ['profile', SESSION_TARGET[v.session]])
}

const exitCodeOf = (text) => (text === 'null' ? null : /^-?\d+$/.test(text ?? '') ? Number(text) : undefined)

const logErrors = (v) => [
  ...need(v, ['profile', 'session', 'startedAt', 'endedAt', 'exitCode']),
  ...(v.session !== undefined && !['A', 'B', 'C', 'none'].includes(v.session) ? ['--session must be A, B, C or none'] : []),
  ...(v.exitCode !== undefined && exitCodeOf(v.exitCode) === undefined ? ['--exit-code must be an integer or null'] : []),
  ...(v.trigger !== undefined && !TRIGGERS.includes(v.trigger) ? [`--trigger must be ${TRIGGERS.join(' or ')}`] : []),
]

/** @returns {{ ok: true, verb, args } | { ok: false, errors: string[] }} */
export const parseScheduledArgs = (argv) => {
  const [verb, ...rest] = argv
  if (verb === 'field') return rest.length > 0 ? { ok: true, verb, args: { paths: rest } } : { ok: false, errors: ['field needs at least one dot path'] }
  if (verb !== 'session' && verb !== 'log') return { ok: false, errors: [`unknown verb ${verb ?? '(none)'}: session, log or field`] }
  const s = walk(rest, { values: {}, errors: [] })
  const errors = [...s.errors, ...(verb === 'session' ? sessionErrors(s.values) : logErrors(s.values))]
  if (errors.length > 0) return { ok: false, errors }
  const args = verb === 'log' ? { ...s.values, exitCode: exitCodeOf(s.values.exitCode), skip: s.values.skip === true, trigger: s.values.trigger ?? 'terminal' } : s.values
  return { ok: true, verb, args }
}

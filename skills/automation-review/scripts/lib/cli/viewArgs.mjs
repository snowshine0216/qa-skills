// Pure argv parsing for the read-only views: `status [--profile p]`, `list [--profile p]`,
// `show --case <caseId>`.

export const VIEW_USAGE = 'run.sh status [--profile <id>] | list [--profile <id>] | show --case <caseId>'

const SPECS = Object.freeze({
  status: { values: { '--profile': 'profile' }, required: [] },
  list: { values: { '--profile': 'profile' }, required: [] },
  show: { values: { '--case': 'case' }, required: ['--case'] },
})

const walk = (spec, argv, state, i = 0) => {
  if (i >= argv.length) return state
  const arg = argv[i]
  const key = spec.values[arg]
  if (!key) return walk(spec, argv, { ...state, errors: [...state.errors, `unknown argument ${arg}`] }, i + 1)
  const value = argv[i + 1]
  if (value === undefined || value.startsWith('--')) return walk(spec, argv, { ...state, errors: [...state.errors, `${arg} needs a value`] }, i + 1)
  return walk(spec, argv, { ...state, args: { ...state.args, [key]: value } }, i + 2)
}

/** @returns {{ ok: true, args } | { ok: false, errors: string[] }} */
export const parseViewArgs = (verb, argv) => {
  const spec = SPECS[verb]
  const init = Object.fromEntries(Object.values(spec.values).map((k) => [k, null]))
  const s = walk(spec, argv, { args: init, errors: [] })
  const missing = spec.required.filter((flag) => s.args[spec.values[flag]] === null && !s.errors.some((e) => e.startsWith(flag))).map((flag) => `${flag} is required`)
  const errors = [...s.errors, ...missing]
  return errors.length > 0 ? { ok: false, errors } : { ok: true, args: s.args }
}

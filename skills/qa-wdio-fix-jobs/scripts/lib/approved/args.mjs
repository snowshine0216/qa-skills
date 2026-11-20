// Pure argv parsing for the approved-draft verbs (ADR 0055): `--mode approved-draft` is required on every one,
// so no approved-draft command runs by accident on the human path. Each value flag once, with a value;
// repeatable flags collect a list.
import { APPROVED_DRAFT } from './planMode.mjs'

const camel = (flag) => flag.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())

const step = (spec, state, flag, value) => {
  const name = camel(flag)
  if (spec.repeat?.includes(flag)) return { ...state, [name]: [...(state[name] ?? []), value] }
  if (Object.hasOwn(state, name)) throw new Error(`${flag} given twice`)
  return { ...state, [name]: value }
}

/**
 * spec: { usage, values: ['--run-dir', ...], repeat?: [...], required: ['--run-dir', ...] }
 * @returns the options (camelCase names, mode excluded); throws Error(usage) on bad argv
 */
export const parseApprovedArgs = (spec, argv) => {
  let state = {}
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]]
    const known = flag === '--mode' || spec.values.includes(flag)
    if (!known || value === undefined || value.startsWith('--')) throw new Error(`${flag ?? ''} is not valid here. Usage: ${spec.usage}`)
    state = step(spec, state, flag, value)
  }
  if (state.mode !== APPROVED_DRAFT) throw new Error(`--mode approved-draft is required. Usage: ${spec.usage}`)
  const missing = spec.required.filter((flag) => state[camel(flag)] === undefined)
  if (missing.length > 0) throw new Error(`${missing.join(', ')} required. Usage: ${spec.usage}`)
  const { mode, ...options } = state
  return options
}

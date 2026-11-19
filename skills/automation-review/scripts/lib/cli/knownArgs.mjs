// Pure argv parsing for the `known` verbs (SPEC-review-run "Commands"):
//   known list | seed --from <file> | activate <id> | retire <id>
//   | add --from-case <caseId> --reason <r> [--jira K] [--review-by YYYY-MM-DD] [--note …]
import { isCalendarDate } from '../../../../../lib/qa-review/ids.mjs'
import { KNOWN_ID } from '../rules/knownRegistry.mjs'

export const KNOWN_USAGE = 'run.sh known list | seed --from <grok summary.json> | activate <K-dddd> [--from-case <caseId> | --any-failure] | retire <K-dddd> | ' +
  'add --from-case <caseId> --reason jira|wont-fix|acceptable|baseline-refresh-suite [--jira KEY] [--review-by YYYY-MM-DD] [--note "<text>"]'

const VERBS = Object.freeze(['list', 'seed', 'activate', 'add', 'retire'])

const fail = (...errors) => ({ ok: false, errors })

// --flag value pairs; a value may itself start with "--" only for --note (free text).
const flagPairs = (argv, allowed) => {
  const step = (acc, i) => {
    if (i >= argv.length) return acc
    const flag = argv[i]
    const key = allowed[flag]
    if (!key) return step({ ...acc, errors: [...acc.errors, `unknown argument ${flag}`] }, i + 1)
    const value = argv[i + 1]
    const missing = value === undefined || (value.startsWith('--') && flag !== '--note')
    if (missing) return step({ ...acc, errors: [...acc.errors, `${flag} needs a value`] }, i + 1)
    return step({ ...acc, values: { ...acc.values, [key]: value } }, i + 2)
  }
  return step({ values: {}, errors: [] }, 0)
}

const parseList = (rest) => (rest.length === 0 ? { ok: true, verb: 'list', args: {} } : fail('list takes no arguments'))

const parseSeed = (rest) => {
  const { values, errors } = flagPairs(rest, { '--from': 'from' })
  if (errors.length > 0) return fail(...errors)
  return values.from ? { ok: true, verb: 'seed', args: { from: values.from } } : fail('--from is required')
}

const parseId = (verb) => (rest) => {
  if (rest.length > 1) return fail(`${verb} takes one id`)
  return KNOWN_ID.test(rest[0] ?? '') ? { ok: true, verb, args: { id: rest[0] } } : fail(`${verb} needs a registry id (K-dddd)`)
}

const parseActivate = (rest) => {
  const [id, ...opts] = rest
  if (!KNOWN_ID.test(id ?? '')) return fail('activate needs a registry id (K-dddd)')
  if (opts.length > 0 && !opts[0].startsWith('--')) return fail('activate takes one id')
  const anyFailure = opts.includes('--any-failure')
  const { values, errors } = flagPairs(opts.filter((o) => o !== '--any-failure'), { '--from-case': 'fromCase' })
  if (errors.length > 0) return fail(...errors)
  if (anyFailure && values.fromCase) return fail('--from-case and --any-failure are exclusive')
  return { ok: true, verb: 'activate', args: { id, fromCase: values.fromCase ?? null, anyFailure } }
}

const ADD_FLAGS = Object.freeze({ '--from-case': 'fromCase', '--reason': 'reason', '--jira': 'jira', '--review-by': 'reviewBy', '--note': 'note' })

const parseAdd = (rest) => {
  const { values, errors } = flagPairs(rest, ADD_FLAGS)
  const all = [
    ...errors,
    ...(values.fromCase || errors.some((e) => e.startsWith('--from-case')) ? [] : ['--from-case is required']),
    ...(values.reason || errors.some((e) => e.startsWith('--reason')) ? [] : ['--reason is required']),
    ...(values.reviewBy && !isCalendarDate(values.reviewBy) ? ['--review-by must be YYYY-MM-DD (a real calendar date)'] : []),
  ]
  if (all.length > 0) return fail(...all)
  const { fromCase, reason, jira = null, reviewBy = null, note = null } = values
  return { ok: true, verb: 'add', args: { fromCase, reason, jira, reviewBy, note } }
}

const PARSERS = Object.freeze({ list: parseList, seed: parseSeed, activate: parseActivate, retire: parseId('retire'), add: parseAdd })

/** @returns {{ ok: true, verb, args } | { ok: false, errors: string[] }} */
export const parseKnownArgs = (argv) => {
  const [verb, ...rest] = argv
  if (verb === undefined) return fail(`a verb is required: ${VERBS.join(', ')}`)
  const parser = PARSERS[verb]
  return parser ? parser(rest) : fail(`unknown verb ${verb}`)
}

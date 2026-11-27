import { humanMinutesProblem, withHumanMinutes } from './humanMinutes.mjs'
import { canonicalizeLibraryUrl } from './libraryUrl.mjs'

export const USAGE = [
  'Usage: bash skills/qa-wdio-author/scripts/run.sh <FEATURE> [--env <alias>] [--env-url <https Library URL>] \\',
  '  (--qa-plan <path> [--plan-text <extracted-text>] | --qa-run <feature/runs/run>) --automation-user <name> [--ineligible-user <name>] \\',
  '  [--user role=username] [--password-env role=ENV_VAR] [--bind-map <path>] \\',
  '  [--ci-job <name>] [--request-file <path>] [--supersede-run <id>] \\',
  '  [--resume] [--legacy-plan] [--run-id <id>] [--approve-plan] [--plan-feedback FEEDBACK_FILE] [--human-minutes <n>]',
].join('\n')

export class UsageError extends Error {
  constructor(detail) {
    super(`${USAGE}\n\n${detail}`)
    this.name = 'UsageError'
    this.code = 1
  }
}

const VALUE_FLAGS = Object.freeze({
  '--env': 'env',
  '--env-url': 'envUrl',
  '--qa-plan': 'qaPlan',
  '--plan-text': 'planText',
  '--qa-run': 'qaRun',
  '--automation-user': 'automationUser',
  '--ineligible-user': 'ineligibleUser',
  '--bind-map': 'bindMap',
  '--ci-job': 'ciJob',
  '--request-file': 'requestFile',
  '--run-id': 'runId',
  '--supersede-run': 'supersedeRun',
  '--plan-feedback': 'planFeedback',
  '--human-minutes': 'humanMinutes',
})

const BOOLEAN_FLAGS = Object.freeze({
  '--resume': 'resume',
  '--legacy-plan': 'legacyPlan',
  '--approve-plan': 'approvePlan',
})

const takeValue = (flag, argv, index) => {
  const value = argv[index + 1]
  if (value == null || String(value).startsWith('--')) {
    throw new UsageError(`${flag} requires a value`)
  }
  return value
}

function parseRolePair(flag, raw, rightLabel) {
  const text = String(raw)
  const index = text.indexOf('=')
  const role = (index === -1 ? '' : text.slice(0, index)).trim()
  const right = (index === -1 ? '' : text.slice(index + 1)).trim()
  if (!role) throw new UsageError(`${flag} requires a role`)
  if (!right) throw new UsageError(`${flag} requires a ${rightLabel}`)
  return { role, value: right }
}

function appendUser(users, raw) {
  const { role, value } = parseRolePair('--user', raw, 'username')
  if (users.some((entry) => entry.role === role)) {
    throw new UsageError(`duplicate --user role: ${role}`)
  }
  return [...users, { role, username: value }]
}

function appendPasswordEnv(passwordEnv, raw) {
  const { role, value } = parseRolePair('--password-env', raw, 'ENV_VAR')
  if (Object.hasOwn(passwordEnv, role)) {
    throw new UsageError(`duplicate --password-env role: ${role}`)
  }
  return { ...passwordEnv, [role]: value }
}

function resolveEnv(parsed, config) {
  const alias = parsed.envProvided ? parsed.env : config.defaults.default_env_alias
  if (!Object.hasOwn(config.environments, alias)) {
    throw new UsageError(`unknown --env: ${alias}`)
  }
  if (!parsed.envUrlProvided) return { env: alias, envUrl: config.environments[alias] }
  try {
    return { env: alias, envUrl: canonicalizeLibraryUrl(parsed.envUrl) }
  } catch (error) {
    throw new UsageError(error.message)
  }
}

function consumeFlag(arg, argv, index, parsed) {
  if (BOOLEAN_FLAGS[arg]) return { parsed: { ...parsed, [BOOLEAN_FLAGS[arg]]: true }, skip: 0 }
  if (arg === '--user') {
    return { parsed: { ...parsed, users: appendUser(parsed.users, takeValue(arg, argv, index)) }, skip: 1 }
  }
  if (arg === '--password-env') {
    return {
      parsed: { ...parsed, passwordEnv: appendPasswordEnv(parsed.passwordEnv, takeValue(arg, argv, index)) },
      skip: 1,
    }
  }
  const valueKey = VALUE_FLAGS[arg]
  if (!valueKey) throw new UsageError(`unknown flag: ${arg}`)
  const next = { ...parsed, [valueKey]: takeValue(arg, argv, index) }
  if (valueKey === 'env') next.envProvided = true
  if (valueKey === 'envUrl') next.envUrlProvided = true
  return { parsed: next, skip: 1 }
}

export function parseArgs(argv = [], config) {
  if (!config?.environments || !config?.defaults) {
    throw new UsageError('author config is required')
  }
  let parsed = {
    env: config.defaults.default_env_alias,
    envProvided: false,
    envUrlProvided: false,
    resume: false,
    legacyPlan: false,
    approvePlan: false,
    users: [],
    passwordEnv: {},
  }
  let feature = ''

  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index])
    if (!arg.startsWith('--')) {
      if (feature) throw new UsageError(`unexpected positional argument: ${arg}`)
      feature = arg
      continue
    }
    const consumed = consumeFlag(arg, argv, index, parsed)
    parsed = consumed.parsed
    index += consumed.skip
  }

  if (!feature.trim()) throw new UsageError('FEATURE is required')
  if (parsed.qaRun && parsed.qaPlan) throw new UsageError('--qa-run and --qa-plan are mutually exclusive')
  if (parsed.planText && parsed.qaRun) throw new UsageError('--plan-text requires --qa-plan, not --qa-run')
  const minutesProblem = humanMinutesProblem(parsed)
  if (minutesProblem) throw new UsageError(minutesProblem)
  const env = resolveEnv(parsed, config)
  return { ...withHumanMinutes(parsed), ...env, feature: feature.trim() }
}

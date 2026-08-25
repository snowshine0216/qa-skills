import { DEFAULT_ENV, ENV_URLS } from './envMap.mjs'

export const USAGE = [
  'Usage: bash skills/qa-wdio-author/scripts/run.sh <FEATURE> [--env u6btx|pq2sm] \\',
  '  --qa-plan <path> --automation-user <name> [--ineligible-user <name>] \\',
  '  [--bind-map <path>] [--ci-job <name>] [--request-file <path>] \\',
  '  [--resume] [--run-id <id>] [--approve-plan]',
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
  '--qa-plan': 'qaPlan',
  '--automation-user': 'automationUser',
  '--ineligible-user': 'ineligibleUser',
  '--bind-map': 'bindMap',
  '--ci-job': 'ciJob',
  '--request-file': 'requestFile',
  '--run-id': 'runId',
})

const BOOLEAN_FLAGS = Object.freeze({
  '--resume': 'resume',
  '--approve-plan': 'approvePlan',
})

const takeValue = (flag, argv, index) => {
  const value = argv[index + 1]
  if (value == null || String(value).startsWith('--')) {
    throw new UsageError(`${flag} requires a value`)
  }
  return value
}

export function parseArgs(argv = []) {
  const parsed = {
    env: DEFAULT_ENV,
    envProvided: false,
    resume: false,
    approvePlan: false,
  }
  let feature = ''

  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index])
    if (!arg.startsWith('--')) {
      if (feature) throw new UsageError(`unexpected positional argument: ${arg}`)
      feature = arg
      continue
    }
    const booleanKey = BOOLEAN_FLAGS[arg]
    if (booleanKey) {
      parsed[booleanKey] = true
      continue
    }
    const valueKey = VALUE_FLAGS[arg]
    if (!valueKey) throw new UsageError(`unknown flag: ${arg}`)
    parsed[valueKey] = takeValue(arg, argv, index)
    if (valueKey === 'env') parsed.envProvided = true
    index += 1
  }

  if (!feature.trim()) throw new UsageError('FEATURE is required')
  if (!Object.hasOwn(ENV_URLS, parsed.env)) {
    throw new UsageError(`unknown --env: ${parsed.env} (expected u6btx|pq2sm)`)
  }

  return {
    ...parsed,
    feature: feature.trim(),
    envUrl: ENV_URLS[parsed.env],
  }
}

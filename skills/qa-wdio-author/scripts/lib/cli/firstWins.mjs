import { ENV_URLS } from './envMap.mjs'
import { UsageError } from './parseArgs.mjs'

export const FIRST_WINS_FLAGS = Object.freeze({
  env: '--env',
  qa_plan: '--qa-plan',
  automation_user: '--automation-user',
  ineligible_user: '--ineligible-user',
  bind_map: '--bind-map',
  ci_job: '--ci-job',
})

const isSkippedIncoming = (value) => value == null || String(value).trim() === ''

const isUnsetPersisted = (value) => value == null || value === ''

const throwFirstWinsClash = (key, persisted) => {
  throw new UsageError(
    `${FIRST_WINS_FLAGS[key]} first persisted value wins (${persisted}); start a new run to change it`,
  )
}

const stampValue = (key, value) => (
  key === 'env' ? { [key]: value, env_url: ENV_URLS[value] } : { [key]: value }
)

const firstWinsPatch = (task, incoming, key) => {
  const proposed = incoming[key]
  if (isSkippedIncoming(proposed)) return {}
  const next = String(proposed).trim()
  const current = task[key]
  if (isUnsetPersisted(current)) return stampValue(key, next)
  if (String(current).trim() === next) return {}
  throwFirstWinsClash(key, current)
}

export function applyFirstWins(task, incoming = {}) {
  const stamped = Object.keys(FIRST_WINS_FLAGS).reduce(
    (patch, key) => ({ ...patch, ...firstWinsPatch(task, incoming, key) }),
    {},
  )
  return { ...task, ...stamped }
}

import { UsageError } from './parseArgs.mjs'

export const FIRST_WINS_FLAGS = Object.freeze({
  env: '--env',
  env_url: '--env-url',
  qa_plan: '--qa-plan',
  qa_run: '--qa-run',
  automation_user: '--automation-user',
  ineligible_user: '--ineligible-user',
  bind_map: '--bind-map',
  ci_job: '--ci-job',
  users: '--user',
  role_env: '--password-env',
  legacy_plan: '--legacy-plan',
})

const isUsers = (key) => key === 'users'
const isRoleEnv = (key) => key === 'role_env'

const isSkippedIncoming = (key, value) => {
  if (value == null) return true
  if (isUsers(key)) return !Array.isArray(value) || value.length === 0
  if (isRoleEnv(key)) return typeof value !== 'object' || Object.keys(value).length === 0
  return String(value).trim() === ''
}

const isUnsetPersisted = (key, value) => {
  if (value == null || value === '') return true
  if (isUsers(key)) return Array.isArray(value) && value.length === 0
  if (isRoleEnv(key)) return typeof value === 'object' && Object.keys(value).length === 0
  return false
}

function canonicalUsers(value) {
  return JSON.stringify(
    [...value]
      .map((entry) => ({ role: String(entry.role), username: String(entry.username) }))
      .sort((left, right) => left.role.localeCompare(right.role)),
  )
}

function canonicalRoleEnv(value) {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(value)
        .map(([role, name]) => [role, String(name)])
        .sort(([left], [right]) => left.localeCompare(right)),
    ),
  )
}

function canonical(key, value) {
  if (isUsers(key)) return canonicalUsers(value)
  if (isRoleEnv(key)) return canonicalRoleEnv(value)
  return String(value).trim()
}

function copiedValue(key, value) {
  if (isUsers(key)) return value.map((entry) => ({ role: entry.role, username: entry.username }))
  if (isRoleEnv(key)) return { ...value }
  return typeof value === 'string' ? value.trim() : value
}

const throwFirstWinsClash = (key, persisted) => {
  const shown = persisted != null && typeof persisted === 'object'
    ? JSON.stringify(persisted)
    : persisted
  throw new UsageError(
    `${FIRST_WINS_FLAGS[key]} first persisted value wins (${shown}); start a new run to change it`,
  )
}

const stampValue = (key, value, environments) => {
  if (key !== 'env') return { [key]: copiedValue(key, value) }
  const envUrl = environments?.[value]
  return envUrl ? { env: value, env_url: envUrl } : { env: value }
}

const firstWinsPatch = (task, incoming, key, environments) => {
  const proposed = incoming[key]
  if (isSkippedIncoming(key, proposed)) return {}
  const current = task[key]
  if (isUnsetPersisted(key, current)) return stampValue(key, proposed, environments)
  if (canonical(key, current) === canonical(key, proposed)) return {}
  throwFirstWinsClash(key, current)
}

export function applyFirstWins(task, incoming = {}, { environments } = {}) {
  const stamped = Object.keys(FIRST_WINS_FLAGS).reduce(
    (patch, key) => ({ ...patch, ...firstWinsPatch(task, incoming, key, environments) }),
    {},
  )
  return { ...task, ...stamped }
}

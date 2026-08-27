const SCALAR_KEYS = Object.freeze([
  'feature',
  'run_id',
  'env',
  'env_url',
  'qa_plan',
  'request_file',
  'automation_user',
  'plan_digest',
  'pr_url',
  'ci_job',
])

function isEmpty(value) {
  return value == null || value === ''
}

function copiedUsers(users) {
  if (!Array.isArray(users)) return null
  const copied = users.map((entry) => {
    const row = {}
    if (!isEmpty(entry?.role)) row.role = entry.role
    if (!isEmpty(entry?.username)) row.username = entry.username
    return row
  }).filter((entry) => Object.keys(entry).length > 0)
  return copied.length ? copied : null
}

function copiedRoleEnv(roleEnv) {
  if (!roleEnv || typeof roleEnv !== 'object' || Array.isArray(roleEnv)) return null
  const copied = {}
  for (const [role, name] of Object.entries(roleEnv)) {
    if (!isEmpty(name)) copied[role] = String(name)
  }
  return Object.keys(copied).length ? copied : null
}

function copiedScalars(task) {
  const params = {}
  for (const key of SCALAR_KEYS) {
    if (!isEmpty(task[key])) params[key] = task[key]
  }
  return params
}

/** Pure: allowlisted `{ entry, params }` for one stage invocation. */
export function stageInvocationParams({ stage, task = {} } = {}) {
  const safeTask = task && typeof task === 'object' && !Array.isArray(task) ? task : {}
  const params = copiedScalars(safeTask)
  const users = copiedUsers(safeTask.users)
  if (users) params.users = users
  const roleEnv = copiedRoleEnv(safeTask.role_env)
  if (roleEnv) params.role_env = roleEnv
  if (safeTask.analyze_attempt != null && safeTask.analyze_attempt !== '') {
    const attempt = Number(safeTask.analyze_attempt)
    if (Number.isFinite(attempt)) params.analyze_attempt = attempt
  }
  return {
    entry: `qa-wdio-author ${stage}`,
    params,
  }
}

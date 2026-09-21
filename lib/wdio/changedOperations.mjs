import { execFileSync } from 'node:child_process'

const GIT_TIMEOUT_MS = 8000
const listed = (value) => (Array.isArray(value) ? value : [])

function actionOf(status) {
  if (status.startsWith('A')) return 'create'
  if (status.startsWith('D')) return 'delete'
  return 'modify'
}

export function parseChangedOperations(bytes) {
  const fields = Buffer.from(bytes ?? '')
    .toString('utf8')
    .split('\0')
  const changes = []
  for (let index = 0; index < fields.length - 1;) {
    const status = fields[index++]
    const path = fields[index++]
    if (path) changes.push({ path, action: actionOf(status) })
  }
  return changes
}

function runGit(execFileSyncFn, worktreePath, args, timeout) {
  return execFileSyncFn('git', args, {
    cwd: worktreePath,
    encoding: 'buffer',
    timeout,
  })
}

export function readChangedOperations({
  worktreePath,
  baseRef,
  headRef,
  execFileSyncFn = execFileSync,
  timeoutMs = GIT_TIMEOUT_MS,
} = {}) {
  try {
    const tracked = parseChangedOperations(
      runGit(
        execFileSyncFn,
        worktreePath,
        [
          'diff',
          '--name-status',
          '-z',
          '--no-renames',
          baseRef,
          ...(headRef ? [headRef] : []),
          '--',
        ],
        timeoutMs,
      ),
    )
    const untracked = runGit(
      execFileSyncFn,
      worktreePath,
      ['ls-files', '--others', '--exclude-standard', '-z', '--'],
      timeoutMs,
    )
      .toString('utf8')
      .split('\0')
      .filter(Boolean)
      .map((path) => ({ path, action: 'create' }))
    const changes = [
      ...new Map([...tracked, ...untracked].map((change) => [change.path, change])).values(),
    ].sort((left, right) => left.path.localeCompare(right.path))
    return { ok: true, errors: [], changes }
  } catch (error) {
    return {
      ok: false,
      errors: [`cannot inspect changed operations: ${error.message}`],
      changes: [],
    }
  }
}

function authorizedActions(contract = {}) {
  const actions = new Map()
  for (const path of [contract.config_path, ...listed(contract.spec_paths)].filter(Boolean)) {
    actions.set(path, 'modify')
  }
  for (const change of listed(contract.declared_changes)) {
    if (change?.path) actions.set(change.path, change.action)
  }
  return actions
}

export function operationAuthorizationErrors(changes, contract = {}) {
  const authorized = authorizedActions(contract)
  return listed(changes).flatMap(({ path, action }) => {
    if (!authorized.has(path)) return [`changed path ${path} is not approved by the contract`]
    if (authorized.get(path) === action) return []
    return [
      `changed path ${path} operation ${action} does not match approved ${authorized.get(path)}`,
    ]
  })
}

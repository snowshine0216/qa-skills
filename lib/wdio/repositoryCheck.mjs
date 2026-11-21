// I/O adapter for the target checkout's repository-owned WDIO architecture checker.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const SCHEMA_VERSION = 'wdio-spec-architecture/v1'
const CHECKER_PATH = 'tests/wdio/scripts/spec-architecture/check.mjs'
const SOURCE_MODES = Object.freeze(['worktree', 'index', 'revision'])
const SHA256 = /^[a-f0-9]{64}$/
const TIMEOUT_MS = 30_000
const TOP_LEVEL_KEYS = Object.freeze(['files', 'issues', 'ok', 'schemaVersion', 'sourceMode'])
const ISSUE_KEYS = Object.freeze(['column', 'line', 'message', 'path', 'ruleId'])
const FILE_KEYS = Object.freeze(['path', 'sha256'])

function sameKeys(value, expected) {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) return false
  return JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...expected].sort())
}

function pathError(path) {
  if (typeof path !== 'string' || path === '') return 'must be a repo-relative POSIX path'
  if (path.includes('\\') || path.startsWith('/') || path.startsWith('./')) {
    return 'must be a repo-relative POSIX path'
  }
  if (path.split('/').some((part) => ['', '.', '..'].includes(part))) {
    return 'must be a repo-relative POSIX path'
  }
  return null
}

function issueErrors(issue, index) {
  const prefix = `issues[${index}]`
  if (!sameKeys(issue, ISSUE_KEYS)) return [`${prefix} has invalid fields`]
  const errors = []
  if (pathError(issue.path)) errors.push(`${prefix}.path must be a repo-relative POSIX path`)
  for (const field of ['ruleId', 'message']) {
    if (typeof issue[field] !== 'string' || issue[field].trim() === '') {
      errors.push(`${prefix}.${field} must be a non-empty string`)
    }
  }
  for (const field of ['line', 'column']) {
    if (!Number.isSafeInteger(issue[field]) || issue[field] < 1) {
      errors.push(`${prefix}.${field} must be a positive integer`)
    }
  }
  return errors
}

function fileErrors(file, index) {
  const prefix = `files[${index}]`
  if (!sameKeys(file, FILE_KEYS)) return [`${prefix} has invalid fields`]
  const errors = []
  if (pathError(file.path)) errors.push(`${prefix}.path must be a repo-relative POSIX path`)
  if (!SHA256.test(String(file.sha256 ?? ''))) errors.push(`${prefix}.sha256 must be 64 hex`)
  return errors
}

function sortedErrors(items, keyOf, label) {
  const keys = items.map(keyOf)
  const expected = [...new Set(keys)].sort((left, right) => left.localeCompare(right))
  return JSON.stringify(keys) === JSON.stringify(expected) ? [] : [`${label} must be unique and sorted`]
}

function protocolErrors(value) {
  if (!sameKeys(value, TOP_LEVEL_KEYS)) return ['checker output has invalid fields']
  const errors = []
  if (value.schemaVersion !== SCHEMA_VERSION) errors.push(`schemaVersion must be ${SCHEMA_VERSION}`)
  if (typeof value.ok !== 'boolean') errors.push('ok must be boolean')
  if (!Array.isArray(value.issues)) errors.push('issues must be an array')
  if (!Array.isArray(value.files)) errors.push('files must be an array')
  if (!SOURCE_MODES.includes(value.sourceMode)) errors.push('sourceMode is invalid')
  if (errors.length > 0) return errors
  const issueDetails = value.issues.flatMap(issueErrors)
  const fileDetails = value.files.flatMap(fileErrors)
  const issueOrder =
    issueDetails.length === 0
      ? sortedErrors(
          value.issues,
          (item) =>
            [item.path, String(item.line).padStart(16, '0'), String(item.column).padStart(16, '0'), item.ruleId].join(
              '\0',
            ),
          'issues',
        )
      : []
  const fileOrder = fileDetails.length === 0 ? sortedErrors(value.files, (item) => item.path, 'files') : []
  const coherence = value.ok && value.issues.length > 0 ? ['ok cannot be true with issues'] : []
  return [...issueDetails, ...fileDetails, ...issueOrder, ...fileOrder, ...coherence]
}

function inputErrors({ worktreePath, specPaths, sourceMode, base, head }) {
  const errors = []
  if (typeof worktreePath !== 'string' || worktreePath.trim() === '') {
    errors.push('worktreePath is required')
  }
  if (!SOURCE_MODES.includes(sourceMode)) errors.push('sourceMode is invalid')
  if (!Array.isArray(specPaths)) errors.push('specPaths must be an array')
  else {
    errors.push(
      ...specPaths.flatMap((path, index) =>
        pathError(path) ? [`specPaths[${index}] must be a repo-relative POSIX path`] : [],
      ),
    )
    if (specPaths.length === 0) errors.push('repository check requires a requested source path')
  }
  if (sourceMode === 'revision' && (!base || !head)) {
    errors.push('revision mode requires base and head')
  }
  return errors
}

function checkerArgs({ sourceMode, specPaths, base, head }) {
  if (sourceMode === 'index') return ['--staged']
  if (sourceMode === 'revision') {
    return ['--base', base, '--head', head, ...specPaths.flatMap((path) => ['--spec', path])]
  }
  return ['--worktree', ...specPaths.flatMap((path) => ['--spec', path])]
}

function adapterFailure(sourceMode, errors, result) {
  const empty = {
    schemaVersion: SCHEMA_VERSION,
    ok: false,
    issues: [],
    files: [],
    sourceMode: SOURCE_MODES.includes(sourceMode) ? sourceMode : 'worktree',
  }
  return { ...(result ?? empty), ok: false, errors }
}

function parseOutput(stdout, sourceMode) {
  try {
    return { value: JSON.parse(String(stdout ?? '').trim()) }
  } catch {
    return {
      failure: adapterFailure(sourceMode, ['repository checker stdout is not JSON']),
    }
  }
}

function coverageErrors(result, specPaths) {
  const returned = new Set(result.files.map((file) => file.path))
  return [...new Set(specPaths)]
    .filter((path) => !returned.has(path))
    .map((path) => `repository checker omitted requested source: ${path}`)
}

function worktreeDigestErrors(worktreePath, result) {
  return result.files.flatMap((file) => {
    try {
      const digest = createHash('sha256')
        .update(readFileSync(join(worktreePath, file.path)))
        .digest('hex')
      return digest === file.sha256 ? [] : [`repository checker digest mismatch: ${file.path}`]
    } catch {
      return [`repository checker source is unreadable: ${file.path}`]
    }
  })
}

export function checkRepositorySpecs(options = {}) {
  const { worktreePath, specPaths = [], sourceMode = 'worktree', base, head } = options
  const invalidInput = inputErrors({
    worktreePath,
    specPaths,
    sourceMode,
    base,
    head,
  })
  if (invalidInput.length > 0) return adapterFailure(sourceMode, invalidInput)
  const checker = join(worktreePath, CHECKER_PATH)
  if (!existsSync(checker)) return adapterFailure(sourceMode, ['repository checker is missing'])
  const spawned = (options.spawnSyncFn ?? spawnSync)(
    process.execPath,
    [checker, ...checkerArgs({ sourceMode, specPaths, base, head })],
    {
      cwd: worktreePath,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: options.timeoutMs ?? TIMEOUT_MS,
      env: options.env,
    },
  )
  const parsed = parseOutput(spawned.stdout, sourceMode)
  if (parsed.failure) return parsed.failure
  const shapeErrors = protocolErrors(parsed.value)
  if (shapeErrors.length > 0) return adapterFailure(sourceMode, shapeErrors)
  const modeErrors =
    parsed.value.sourceMode === sourceMode ? [] : [`repository checker sourceMode must be ${sourceMode}`]
  const requestedErrors = coverageErrors(parsed.value, specPaths)
  const digestErrors = sourceMode === 'worktree' ? worktreeDigestErrors(worktreePath, parsed.value) : []
  const exitErrors =
    spawned.status !== 0 && parsed.value.ok
      ? [`repository checker exit ${spawned.status ?? 'unknown'} cannot report ok`]
      : []
  const errors = [...modeErrors, ...requestedErrors, ...digestErrors, ...exitErrors]
  if (errors.length > 0) return adapterFailure(sourceMode, errors, parsed.value)
  return parsed.value
}

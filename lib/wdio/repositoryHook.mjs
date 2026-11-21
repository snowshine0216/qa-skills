import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const INSTALLER_PATH = 'tests/wdio/scripts/spec-architecture/installHook.mjs'
const TIMEOUT_MS = 30_000

function failure(errors, value = {}) {
  return { ...value, ok: false, errors }
}

function validResult(value) {
  return value
    && typeof value === 'object'
    && !Array.isArray(value)
    && typeof value.ok === 'boolean'
    && typeof value.status === 'string'
    && typeof value.hook === 'string'
    && typeof value.backup === 'string'
}

function parseResult(stdout) {
  try {
    const value = JSON.parse(String(stdout ?? '').trim())
    return validResult(value)
      ? { value }
      : { failure: failure(['repository hook installer output has invalid fields']) }
  } catch {
    return { failure: failure(['repository hook installer stdout is not JSON']) }
  }
}

function invoke(command, options = {}) {
  const { worktreePath } = options
  if (typeof worktreePath !== 'string' || worktreePath.trim() === '') {
    return failure(['worktreePath is required'])
  }
  const installer = join(worktreePath, INSTALLER_PATH)
  if (!existsSync(installer)) return failure(['repository hook installer is missing'])
  const result = (options.spawnSyncFn ?? spawnSync)(
    process.execPath,
    [installer, command],
    {
      cwd: worktreePath,
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      timeout: options.timeoutMs ?? TIMEOUT_MS,
      env: options.env,
    },
  )
  const parsed = parseResult(result.stdout)
  if (parsed.failure) return parsed.failure
  const errors = []
  if (!parsed.value.ok) errors.push(`repository hook status ${parsed.value.status}`)
  if (result.status !== 0) errors.push(`repository hook installer exited ${result.status ?? 'unknown'}`)
  if (result.error) errors.push(`repository hook installer failed: ${result.error.message}`)
  return { ...parsed.value, ok: errors.length === 0, errors }
}

export function checkRepositoryHook(options = {}) {
  return invoke('--check', options)
}

export function installRepositoryHook(options = {}) {
  return invoke('--install', options)
}

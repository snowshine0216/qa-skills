// I/O: git/gh binaries. Tests inject QA_WDIO_GIT and QA_WDIO_GH.
import { spawnSync } from 'node:child_process'
import { PrError } from './prError.mjs'

const present = (value) => String(value ?? '').trim()

export function resolveGitBin(env) {
  if (present(env?.VITEST) && !present(env?.QA_WDIO_GIT)) {
    throw new PrError('tests must inject QA_WDIO_GIT')
  }
  return present(env?.QA_WDIO_GIT) || 'git'
}

export function resolveGhBin(env) {
  if (present(env?.VITEST) && !present(env?.QA_WDIO_GH)) {
    throw new PrError('tests must inject QA_WDIO_GH')
  }
  return present(env?.QA_WDIO_GH) || 'gh'
}

function spawnBin(bin, args, { cwd, env, allowFail = false }) {
  const result = spawnSync(bin, args, { cwd, encoding: 'utf8', env })
  if (!allowFail && result.status !== 0) {
    const detail = String(
      result.stderr || result.stdout || result.error?.message || `${bin} ${args[0]} failed`,
    ).trim()
    throw new PrError(detail)
  }
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  }
}

export function runGit(env, cwd, args, options = {}) {
  return spawnBin(resolveGitBin(env), args, { cwd, env, ...options })
}

export function runGh(env, cwd, args, options = {}) {
  return spawnBin(resolveGhBin(env), args, { cwd, env, ...options })
}

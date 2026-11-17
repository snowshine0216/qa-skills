// I/O edge: run one external command synchronously. Never throws; the caller
// decides what a non-zero status means.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const MAX_BUFFER = 256 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 180_000

export function runCommand({ cmd, args = [], env, input }, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const result = spawnSync(cmd, args, {
    encoding: 'utf8',
    env: env ?? process.env,
    input,
    maxBuffer: MAX_BUFFER,
    timeout: timeoutMs,
  })
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error ? String(result.error.message ?? result.error) : null,
  }
}

// For long operator-facing commands (EKS upgrade): output streams to the terminal.
export function runInherit({ cmd, args = [], env }) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', env: env ?? process.env })
  return { status: result.status }
}

export function resolveBin(name, candidates, exists = existsSync) {
  return candidates.find((path) => exists(path)) ?? name
}

export const firstLine = (text) => String(text ?? '').trim().split('\n')[0] ?? ''

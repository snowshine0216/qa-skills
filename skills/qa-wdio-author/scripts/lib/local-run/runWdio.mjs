// I/O: spawn the local-green WDIO command. Tests inject QA_WDIO_RUNNER.
import { spawnSync } from 'node:child_process'
import { LocalRunError } from './localRunError.mjs'

const present = (value) => String(value ?? '').trim()

function resolveRunner(env) {
  if (present(env?.VITEST) && !present(env?.QA_WDIO_RUNNER)) {
    throw new LocalRunError('tests must inject QA_WDIO_RUNNER')
  }
  return present(env?.QA_WDIO_RUNNER) || 'npm'
}

export function runWdio({ command, env }) {
  const result = spawnSync(resolveRunner(env), command.argv, {
    cwd: command.cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...env, ...command.envPatch, HEADLESS: '1' },
  })
  return {
    exitCode: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? (result.error ? result.error.message : ''),
  }
}

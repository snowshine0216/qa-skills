// I/O: spawn jenkins.mjs. Tests inject QA_WDIO_JENKINS.
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadAuthorConfig } from '../cli/loadConfig.mjs'
import { CiError } from './ciError.mjs'

const present = (value) => String(value ?? '').trim()

const DEFAULT_JENKINS = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../jenkins/scripts/jenkins.mjs',
)

export function resolveJenkinsBin(env) {
  if (present(env?.VITEST) && !present(env?.QA_WDIO_JENKINS)) {
    throw new CiError('tests must inject QA_WDIO_JENKINS')
  }
  return present(env?.QA_WDIO_JENKINS) || DEFAULT_JENKINS
}

export function parseJenkinsJson(stdout, label) {
  try {
    return JSON.parse(String(stdout ?? '').trim())
  } catch {
    throw new CiError(`${label} stdout is not JSON`)
  }
}

export function resolveCiLabel(env, config) {
  const fromEnv = present(env?.QA_WDIO_CI_LABEL)
  if (fromEnv) return fromEnv
  const loaded = config ?? loadAuthorConfig()
  return present(loaded?.defaults?.ci_label)
}

export function runJenkins(env, args, config) {
  const bin = resolveJenkinsBin(env)
  const ciLabel = resolveCiLabel(env, config)
  const result = spawnSync(process.execPath, [bin, '--ci', ciLabel, ...args], {
    encoding: 'utf8',
    env,
  })
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? (result.error ? result.error.message : ''),
  }
}

// Run-environment Fields of a console: env line, versions, test-repo commit. Pure.
import { resolved, unresolved } from '../../../../../../lib/qa-review/index.mjs'
import { parseEnvLine } from './parse/envLine.mjs'
import { parseVersions } from './parse/versions.mjs'
import { parseCheckouts, testRepoCommit } from './parse/checkout.mjs'
import { consoleSource } from './parse/lines.mjs'

const NO_ENV = 'no npm run regression env line in the console'
const REPO_REASON = 'test repo remote not parsed yet'

const fromEnv = (env, key, reason = NO_ENV) =>
  env?.[key] != null ? resolved(env[key], consoleSource(env.line)) : unresolved(reason)

const passwordField = (env) => {
  if (!env) return unresolved(NO_ENV, { secret: true })
  if (!env.ciPassword) return unresolved('no --params.credentials.password on the env line', { secret: true })
  return resolved(env.ciPassword.value, consoleSource(env.line), { secret: true })
}

const versionField = (version, which) =>
  version ? resolved(version.value, version.source) : unresolved(`no ${which} version line in the console`)

const commitField = (text, env) => {
  if (!env?.branch) return unresolved('no --branch on the env line to pick the test repo checkout')
  const pick = testRepoCommit(parseCheckouts(text), env.branch)
  return pick ? resolved(pick.sha, consoleSource(pick.line)) : unresolved(`no checkout of branch ${env.branch} in the console`)
}

/** Every env Field unresolved with one reason (console unreadable). */
export const unreadableEnv = (reason) => ({
  baseUrl: unresolved(reason),
  ciUser: unresolved(reason),
  webServerUser: unresolved(reason),
  password: unresolved(reason, { secret: true }),
  libraryVersion: unresolved(reason),
  iServerVersion: unresolved(reason),
  repo: unresolved(reason),
  commit: unresolved(reason),
})

export const envFields = (text) => {
  const env = parseEnvLine(text)
  const versions = parseVersions(text)
  return {
    baseUrl: fromEnv(env, 'baseUrl'),
    ciUser: fromEnv(env, 'ciUser'),
    webServerUser: fromEnv(env, 'webServerUser'),
    password: passwordField(env),
    libraryVersion: versionField(versions.library, 'Library'),
    iServerVersion: versionField(versions.iserver, 'iServer'),
    repo: unresolved(REPO_REASON),
    commit: commitField(text, env),
  }
}

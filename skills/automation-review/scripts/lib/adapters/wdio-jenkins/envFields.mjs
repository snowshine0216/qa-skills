// Run-environment Fields of a console: env line, versions, test-repo remote and commit. Pure.
import { resolved, unresolved } from '../../../../../../lib/qa-review/index.mjs'
import { parseEnvLine } from './parse/envLine.mjs'
import { parseVersions } from './parse/versions.mjs'
import { parseCheckouts, testRepoCommit } from './parse/checkout.mjs'
import { checkoutRemote, parseRemotes } from './parse/remote.mjs'
import { consoleSource } from './parse/lines.mjs'

const NO_ENV = 'no npm run regression env line in the console'
const NO_BRANCH = 'no --branch on the env line to pick the test repo checkout'

const fromEnv = (env, key, reason = NO_ENV) =>
  env?.[key] != null ? resolved(env[key], consoleSource(env.line)) : unresolved(reason)

const secretField = (env, key, flag) => {
  if (!env) return unresolved(NO_ENV, { secret: true })
  if (!env[key]) return unresolved(`no --${flag} on the env line`, { secret: true })
  return resolved(env[key].value, consoleSource(env.line), { secret: true })
}

const versionField = (version, which) =>
  version ? resolved(version.value, version.source) : unresolved(`no ${which} version line in the console`)

const bothUnresolved = (reason) => ({ repo: unresolved(reason), commit: unresolved(reason) })

const repoField = (remote, branch, pick) =>
  remote
    ? resolved(remote.url, consoleSource(remote.line))
    : unresolved(`no git remote line before the ${branch} checkout at ${consoleSource(pick.line)}`)

// The test repo is the checkout of the env line's `--branch`; its remote comes from that checkout's block.
const testRepoFields = (text, env) => {
  if (!env?.branch) return bothUnresolved(NO_BRANCH)
  const checkouts = parseCheckouts(text)
  const pick = testRepoCommit(checkouts, env.branch)
  if (!pick) return bothUnresolved(`no checkout of branch ${env.branch} in the console`)
  const remote = checkoutRemote(parseRemotes(text), checkouts, pick)
  return { repo: repoField(remote, env.branch, pick), commit: resolved(pick.sha, consoleSource(pick.line)) }
}

/** Every env Field unresolved with one reason (console unreadable). */
export const unreadableEnv = (reason) => ({
  baseUrl: unresolved(reason),
  ciUser: unresolved(reason),
  webServerUser: unresolved(reason),
  password: unresolved(reason, { secret: true }),
  webServerPassword: unresolved(reason, { secret: true }),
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
    password: secretField(env, 'ciPassword', 'params.credentials.password'),
    webServerPassword: secretField(env, 'webServerPassword', 'params.credentials.webServerPassword'),
    libraryVersion: versionField(versions.library, 'Library'),
    iServerVersion: versionField(versions.iserver, 'iServer'),
    ...testRepoFields(text, env),
  }
}

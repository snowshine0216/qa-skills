import { existsSync, lstatSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { resolveAuthoritativeOutputPath } from '../../output.mjs'
import { resolveMainRepoRoot } from '../../run-trace/paths.mjs'
import { isManagedCheckout } from '../../run-trace/managedCheckout.mjs'

export function assertSafeContent(value) {
  if (typeof value === 'string' && (/(?:Bearer\s+[\w.-]+|(?:api[_-]?key|password|secret|token|authorization)["']?\s*[:=]\s*\S+|https?:\/\/[^/\s]+:[^/\s]+@)/i.test(value))) {
    throw new Error('UNSAFE_CONTENT')
  }
  if (!value || typeof value !== 'object') return
  for (const [key, item] of Object.entries(value)) {
    if (/^(?:password|secret|token|api[_-]?key|authorization|credentials|webhookUrl|authHeader|authorizationHeader|privateKey)$|(?:^|[_-])(?:TOKEN|PASSWORD|SECRET|CREDENTIALS|WEBHOOK_URL)$/i.test(key) ||
      (['restricted', 'customerSensitive', 'rawRestricted'].includes(key) && item === true)) throw new Error('UNSAFE_CONTENT')
    assertSafeContent(item)
  }
}

export function safeId(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,160}$/.test(id)) throw new Error('UNSAFE_ID')
  return id
}

export function assertNoLinks(path) {
  const parent = dirname(path)
  if (parent !== path) assertNoLinks(parent)
  try { if (lstatSync(path).isSymbolicLink()) throw new Error('UNSAFE_SYMLINK') }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  return path
}

function assertPrimaryRoot(primary) {
  if (typeof primary !== 'string' || !isAbsolute(primary) || primary.split('/').includes('..')) throw new Error('UNSAFE_ROOT')
  if (isManagedCheckout(primary) || /\/qa-skills-worktrees\//.test(primary) ||
    (existsSync(primary) && isManagedCheckout(realpathSync(primary)))) throw new Error('MANAGED_ROOT')
  assertNoLinks(primary)
  if (existsSync(join(primary, '.git')) && !lstatSync(join(primary, '.git')).isDirectory()) throw new Error('MANAGED_ROOT')
}

const RECORD_COLLECTIONS = ['fc', 'progress']

function recordCollection(collection) {
  if (!RECORD_COLLECTIONS.includes(collection)) throw new Error('UNSAFE_ROOT')
  return collection
}

export function resolveEvidenceRoot({ fixtureRoot, mainRoot, env, cwd, collection = 'fc' } = {}) {
  recordCollection(collection)
  if (fixtureRoot) {
    if (!isAbsolute(fixtureRoot) || fixtureRoot.split('/').includes('..')) throw new Error('UNSAFE_ROOT')
    return assertNoLinks(fixtureRoot)
  }
  const override = mainRoot ?? (env ?? process.env).QA_SKILLS_MAIN_ROOT
  if (override) assertPrimaryRoot(override)
  const primary = mainRoot ?? resolveMainRepoRoot({ env, cwd })
  assertPrimaryRoot(primary)
  return assertNoLinks(resolveAuthoritativeOutputPath(resolve(primary), 'q4-workflow-evidence', '2026-q4', 'records', collection))
}

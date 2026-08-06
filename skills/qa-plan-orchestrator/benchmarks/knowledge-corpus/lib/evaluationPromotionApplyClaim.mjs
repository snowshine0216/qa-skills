import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { link, lstat, open, realpath } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { EvaluationPromotionApplyError } from './evaluationPromotionApplyIo.mjs'
import { ensureRealDirectory, removeDurable, syncDirectory } from './evaluationPromotionApplyFile.mjs'

const execute = promisify(execFile)
const CLAIM_KEYS = Object.freeze([
  'schema_version', 'promotion_id', 'promotion_digest', 'canonical_target_root', 'target_file',
  'before_file_digest', 'intended_after_file_digest', 'resulting_definition_digest',
  'host', 'pid', 'process_start', 'started_at', 'token', 'attempt_id',
])
const sameKeys = value => value && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).toSorted()) === JSON.stringify([...CLAIM_KEYS].toSorted())
const digest = value => /^sha256:[a-f0-9]{64}$/.test(value)
const processStart = async pid => {
  if (!Number.isSafeInteger(pid) || pid < 1) return null
  try {
    const { stdout } = await execute('/bin/ps', ['-p', String(pid), '-o', 'lstart='], { timeout: 4_000 })
    return stdout.trim() || null
  } catch { return null }
}
const processIsAlive = pid => {
  try { process.kill(pid, 0); return true } catch (error) {
    if (error.code === 'ESRCH') return false
    if (error.code === 'EPERM') return true
    return null
  }
}
const persistenceFailure = (message, details = {}) => new EvaluationPromotionApplyError(
  'APPLY_PERSISTENCE_FAILED', message, details, true,
)

export const evaluationPromotionApplyIdentity = prepared => {
  const payload = JSON.stringify([
    prepared.promotion_digest, prepared.canonical_target_root, prepared.target_file,
  ])
  const key = createHash('sha256').update(payload).digest('hex')
  return Object.freeze({ key, attempt_id: `apply-${key}` })
}

export const evaluationPromotionApplyRoots = stateRoot => Object.freeze({
  root: join(stateRoot, 'evaluation-promotion-applies'),
  claims: join(stateRoot, 'evaluation-promotion-applies', 'claims'),
  attempts: join(stateRoot, 'evaluation-promotion-applies', 'attempts'),
})

const safeOwner = owner => owner ? Object.freeze({
  host: owner.host, pid: owner.pid, process_start: owner.process_start,
  started_at: owner.started_at, promotion_id: owner.promotion_id,
  target_file: owner.target_file, attempt_id: owner.attempt_id,
}) : null

const validClaim = (owner, prepared, identity) => sameKeys(owner)
  && owner.schema_version === 1 && owner.promotion_id === prepared.promotion_id
  && owner.promotion_digest === prepared.promotion_digest
  && owner.canonical_target_root === prepared.canonical_target_root
  && owner.target_file === prepared.target_file && owner.attempt_id === identity.attempt_id
  && digest(owner.before_file_digest)
  && owner.intended_after_file_digest === prepared.resulting_digest
  && owner.resulting_definition_digest === prepared.resulting_definition_digest
  && typeof owner.host === 'string' && owner.host.length > 0
  && Number.isSafeInteger(owner.pid) && owner.pid > 0
  && typeof owner.process_start === 'string' && owner.process_start.length > 0
  && typeof owner.started_at === 'string' && owner.started_at.length > 0
  && typeof owner.token === 'string' && owner.token.length > 0

const readClaim = async (path, root, prepared, identity) => {
  try {
    const entry = await lstat(path)
    if (entry.isSymbolicLink() || !entry.isFile() || await realpath(path) !== resolve(path)) {
      return Object.freeze({ owner: null, malformed: true })
    }
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    let text
    try { text = await handle.readFile('utf8') } finally { await handle.close() }
    if (!text.endsWith('\n')) return Object.freeze({ owner: null, malformed: true })
    const owner = JSON.parse(text)
    return validClaim(owner, prepared, identity)
      ? Object.freeze({ owner: Object.freeze(owner), malformed: false })
      : Object.freeze({ owner: null, malformed: true })
  } catch (error) {
    if (error.code === 'ENOENT') return Object.freeze({ owner: null, malformed: false })
    if (error instanceof SyntaxError) return Object.freeze({ owner: null, malformed: true })
    throw persistenceFailure('Unable to read the apply claim', { reason: error.message, root })
  }
}

const publishClaim = async (root, path, owner) => {
  const temporary = join(root, `.${owner.attempt_id}.${owner.token}.tmp`)
  const handle = await open(temporary, 'wx', 0o600)
  try { await handle.writeFile(`${JSON.stringify(owner, null, 2)}\n`); await handle.sync() } finally { await handle.close() }
  try { await link(temporary, path); await syncDirectory(root) } finally { await removeDurable(temporary) }
}

const inspectClaim = async ({ path, roots, prepared, identity, host, readProcessStart, isAlive }) => {
  const record = await readClaim(path, roots.claims, prepared, identity)
  if (record.malformed) return Object.freeze({ state: 'unverifiable', owner: null, safeOwner: null, malformed: true })
  if (!record.owner) return Object.freeze({ state: 'absent', owner: null, safeOwner: null })
  if (record.owner.host !== host) {
    return Object.freeze({ state: 'unverifiable', owner: record.owner, safeOwner: safeOwner(record.owner) })
  }
  const observed = await readProcessStart(record.owner.pid)
  const state = observed
    ? observed === record.owner.process_start ? 'live' : 'stale'
    : await isAlive(record.owner.pid) === false ? 'stale' : 'unverifiable'
  return Object.freeze({ state, owner: record.owner, safeOwner: safeOwner(record.owner) })
}

const assertClaimOwned = async (context, owner) => {
  const current = await readClaim(context.path, context.roots.claims, context.prepared, context.identity)
  if (current.malformed || current.owner?.token !== owner.token) {
    throw persistenceFailure('Apply claim ownership fence is invalid', { attempt_id: context.identity.attempt_id })
  }
}

const removeClaimOwned = async (context, expected, purpose, afterOwnerRead) => {
  const first = await readClaim(context.path, context.roots.claims, context.prepared, context.identity)
  if (!first.owner) return !first.malformed
  if (first.owner.token !== expected.token) return false
  await afterOwnerRead({ purpose, owner: expected, current: first.owner })
  const current = await readClaim(context.path, context.roots.claims, context.prepared, context.identity)
  if (!current.owner || current.owner.token !== expected.token) return false
  return removeDurable(context.path)
}

const acquireClaim = async ({ context, owner, fence, inspectUnsafe, assertOwned, removeOwned, beforeAcquireAttempt }) => {
  await beforeAcquireAttempt(owner)
  return fence.run(async () => {
    try {
      await publishClaim(context.roots.claims, context.path, owner)
      return Object.freeze({ acquired: true, owner, assertOwned, release: () => removeOwned(owner, 'release') })
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const status = await inspectUnsafe()
      return Object.freeze({
        acquired: false, ...status,
        reclaim: () => status.state === 'stale' && status.owner ? removeOwned(status.owner, 'reclaim') : false,
      })
    }
  })
}

export const createEvaluationPromotionApplyClaim = async ({ stateRoot, prepared }, {
  host = hostname(), pid = process.pid, processStart: ownStart,
  readProcessStart = processStart, processIsAlive: isAlive = processIsAlive,
  now = () => new Date().toISOString(), token = randomUUID,
  beforeAcquireAttempt = async () => {}, afterOwnerRead = async () => {},
} = {}) => {
  const roots = evaluationPromotionApplyRoots(stateRoot)
  await Promise.all([ensureRealDirectory(roots.claims), ensureRealDirectory(roots.attempts)])
  const identity = evaluationPromotionApplyIdentity(prepared)
  const path = join(roots.claims, `${identity.key}.json`)
  const started = ownStart ?? await readProcessStart(pid)
  if (!started) throw persistenceFailure('Apply claim process start identity is unavailable')
  const owner = Object.freeze({
    schema_version: 1, promotion_id: prepared.promotion_id, promotion_digest: prepared.promotion_digest,
    canonical_target_root: prepared.canonical_target_root, target_file: prepared.target_file,
    before_file_digest: prepared.original_digest, intended_after_file_digest: prepared.resulting_digest,
    resulting_definition_digest: prepared.resulting_definition_digest,
    host, pid, process_start: started, started_at: now(), token: token(), attempt_id: identity.attempt_id,
  })
  const fence = createProcessMutex(roots.claims, `apply-claim-${identity.key}`, {
    host, pid, processStart: async () => started, operationType: 'evaluation-promotion-apply.claim',
    busyLabel: 'Evaluation promotion apply claim',
  })
  const context = { path, roots, prepared, identity, host, readProcessStart, isAlive }
  const inspectUnsafe = () => inspectClaim(context)
  const assertOwned = () => assertClaimOwned(context, owner)
  const removeOwned = (expected, purpose) => fence.run(
    () => removeClaimOwned(context, expected, purpose, afterOwnerRead),
  )
  const inspect = () => fence.run(inspectUnsafe)
  const acquire = () => acquireClaim({
    context, owner, fence, inspectUnsafe, assertOwned, removeOwned, beforeAcquireAttempt,
  })
  return Object.freeze({ roots, identity, path, owner, acquire, inspect })
}

import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { link, lstat, open, realpath, rename } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { EvaluationPromotionApplyError } from './evaluationPromotionApplyIo.mjs'
import { removeDurable, syncDirectory } from './evaluationPromotionApplyFile.mjs'

const execute = promisify(execFile)
const OWNER_KEYS = Object.freeze([
  'schema_version', 'operation', 'host', 'pid', 'process_start', 'started_at', 'token', 'attempt_id',
])
const exactKeys = value => value && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).toSorted()) === JSON.stringify([...OWNER_KEYS].toSorted())
const nonEmpty = value => typeof value === 'string' && value.length > 0
const validOwner = owner => exactKeys(owner) && owner.schema_version === 1
  && owner.operation === 'evaluation-promotion-apply' && nonEmpty(owner.host)
  && Number.isSafeInteger(owner.pid) && owner.pid > 0 && nonEmpty(owner.process_start)
  && nonEmpty(owner.started_at) && nonEmpty(owner.token) && nonEmpty(owner.attempt_id)
const processStart = async pid => {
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
const classified = (code, message, retryable) => new EvaluationPromotionApplyError(code, message, {}, retryable)
const persistenceFailure = message => classified('APPLY_PERSISTENCE_FAILED', message, true)
const busy = attemptId => new EvaluationPromotionApplyError(
  'APPLY_IN_PROGRESS', 'Worktree mutation fence is already owned', { attempt_id: attemptId }, true,
)

const readOwner = async path => {
  try {
    const entry = await lstat(path)
    if (entry.isSymbolicLink() || !entry.isFile() || await realpath(path) !== resolve(path)) return null
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    let text
    try { text = await handle.readFile('utf8') } finally { await handle.close() }
    if (!text.endsWith('\n')) return null
    const owner = JSON.parse(text)
    return validOwner(owner) ? Object.freeze(owner) : null
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null
    throw persistenceFailure('Unable to inspect the worktree mutation fence')
  }
}

const publish = async (path, owner, gitDir) => {
  const temporary = join(gitDir, `.index.lock.${owner.token}.tmp`)
  const handle = await open(temporary, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600)
  try { await handle.writeFile(`${JSON.stringify(owner)}\n`); await handle.sync() } finally { await handle.close() }
  let linked = false
  try {
    await link(temporary, path)
    linked = true
    await syncDirectory(gitDir)
  } catch (error) {
    if (linked) await removeOwned(path, owner.token, gitDir)
    throw error
  } finally { await removeDurable(temporary) }
}

const restoreDisplaced = async (retired, path, gitDir) => {
  try {
    await link(retired, path)
    await syncDirectory(gitDir)
    await removeDurable(retired)
    return false
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw persistenceFailure('Worktree mutation fence changed during owned removal')
    }
    throw error
  }
}

const removeOwned = async (path, token, gitDir, afterOwnerRead = async () => {}) => {
  const current = await readOwner(path)
  if (current?.token !== token) return false
  await afterOwnerRead(Object.freeze({ path, token, owner: current }))
  const retired = join(gitDir, `.index.lock.${token}.${randomUUID()}.retired`)
  try { await rename(path, retired) } catch (error) {
    if (error.code === 'ENOENT') return false
    throw persistenceFailure('Unable to retire the owned worktree mutation fence')
  }
  const moved = await readOwner(retired)
  if (moved?.token !== token) return restoreDisplaced(retired, path, gitDir)
  await removeDurable(retired)
  return true
}

const staleOwner = async (owner, localHost, readStart, isAlive) => {
  if (!owner || owner.host !== localHost) return false
  const observed = await readStart(owner.pid)
  if (observed) return observed !== owner.process_start
  return await isAlive(owner.pid) === false
}

export const createEvaluationPromotionWorktreeFence = async ({ targetIdentity, attemptId }, {
  host = hostname(), pid = process.pid, processStart: ownStart,
  readProcessStart = processStart, processIsAlive: isAlive = processIsAlive,
  now = () => new Date().toISOString(), token = randomUUID, afterOwnerRead = async () => {},
} = {}) => {
  const path = join(targetIdentity.gitDir, 'index.lock')
  const started = ownStart ?? await processStart(pid)
  if (!started) throw persistenceFailure('Worktree mutation fence process identity is unavailable')
  const owner = Object.freeze({
    schema_version: 1, operation: 'evaluation-promotion-apply', host, pid,
    process_start: started, started_at: now(), token: token(), attempt_id: attemptId,
  })
  const acquire = async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await publish(path, owner, targetIdentity.gitDir)
        return Object.freeze({
          owner,
          assertOwned: async () => {
            if ((await readOwner(path))?.token !== owner.token) throw persistenceFailure('Worktree mutation fence ownership changed')
          },
          release: () => removeOwned(path, owner.token, targetIdentity.gitDir, afterOwnerRead),
        })
      } catch (error) {
        if (error.code !== 'EEXIST') throw error instanceof EvaluationPromotionApplyError
          ? error : persistenceFailure('Unable to acquire the worktree mutation fence')
        const current = await readOwner(path)
        if (!await staleOwner(current, host, readProcessStart, isAlive)) throw busy(attemptId)
        if (!await removeOwned(path, current.token, targetIdentity.gitDir, afterOwnerRead)) continue
      }
    }
    throw busy(attemptId)
  }
  return Object.freeze({ path, owner, acquire })
}

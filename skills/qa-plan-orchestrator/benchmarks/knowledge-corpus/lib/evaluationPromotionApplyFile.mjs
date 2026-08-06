import { createHash, randomUUID } from 'node:crypto'
import {
  closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync, renameSync,
} from 'node:fs'
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { EvaluationPromotionApplyError } from './evaluationPromotionApplyIo.mjs'

export const digestBytes = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`
const failure = (code, message, details, retryable = false) => {
  throw new EvaluationPromotionApplyError(code, message, details, retryable)
}
const confined = (root, path) => {
  const offset = relative(resolve(root), resolve(path))
  return offset && !offset.startsWith('..') && !isAbsolute(offset)
}

export const syncDirectory = async path => {
  const handle = await open(path, 'r')
  try { await handle.sync() } finally { await handle.close() }
}

export const ensureRealDirectory = async path => {
  await mkdir(path, { recursive: true })
  const entry = await lstat(path)
  if (entry.isSymbolicLink() || !entry.isDirectory() || await realpath(path) !== resolve(path)) {
    failure('APPLY_PERSISTENCE_FAILED', 'Apply state directory is unsafe', { path }, true)
  }
  return path
}

export const removeDurable = async path => {
  try {
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try { await handle.sync() } finally { await handle.close() }
    await unlink(path)
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
  await syncDirectory(dirname(path))
  return true
}

export const readTargetBytes = async prepared => {
  const path = prepared.target_file
  if (!confined(prepared.canonical_target_root, path)) {
    failure('APPLY_TARGET_UNSAFE', 'Governed target escapes the canonical worktree')
  }
  try {
    const entry = await lstat(path)
    if (entry.isSymbolicLink() || !entry.isFile() || await realpath(path) !== resolve(path)) {
      failure('APPLY_TARGET_UNSAFE', 'Governed target must remain a real regular file')
    }
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      if (!(await handle.stat()).isFile()) failure('APPLY_TARGET_UNSAFE', 'Governed target changed file type')
      return await handle.readFile()
    } finally { await handle.close() }
  } catch (error) {
    if (error instanceof EvaluationPromotionApplyError) throw error
    failure('APPLY_TARGET_UNSAFE', 'Governed target is missing or unreadable', { reason: error.message })
  }
}

export const readTargetDigest = async prepared => digestBytes(await readTargetBytes(prepared))

const readTargetBytesSync = prepared => {
  const path = prepared.target_file
  if (!confined(prepared.canonical_target_root, path)) {
    failure('APPLY_TARGET_UNSAFE', 'Governed target escapes the canonical worktree')
  }
  let handle
  try {
    const entry = lstatSync(path)
    if (entry.isSymbolicLink() || !entry.isFile() || realpathSync(path) !== resolve(path)) {
      failure('APPLY_TARGET_UNSAFE', 'Governed target must remain a real regular file')
    }
    handle = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    if (!fstatSync(handle).isFile()) failure('APPLY_TARGET_UNSAFE', 'Governed target changed file type')
    return readFileSync(handle)
  } catch (error) {
    if (error instanceof EvaluationPromotionApplyError) throw error
    failure('APPLY_TARGET_UNSAFE', 'Governed target is missing or unreadable', { reason: error.message })
  } finally {
    if (handle !== undefined) closeSync(handle)
  }
}

const replaceIfDigestMatches = (prepared, temporary, expectedDigest) => {
  const observed = digestBytes(readTargetBytesSync(prepared))
  if (observed === prepared.resulting_digest) return false
  if (observed !== expectedDigest) {
    failure('APPLY_WRITE_CONFLICT', 'Governed target changed before atomic publication', {
      observed_digest: observed, base_digest: expectedDigest,
      resulting_digest: prepared.resulting_digest,
    })
  }
  renameSync(temporary, prepared.target_file)
  return true
}

const writeTemporary = async (prepared, token) => {
  const parent = dirname(prepared.target_file)
  const entry = await lstat(prepared.target_file)
  const path = join(parent, `.${basename(prepared.target_file)}.${token}.${randomUUID()}.tmp`)
  const handle = await open(path, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, entry.mode & 0o777)
  try { await handle.writeFile(prepared.resulting_bytes, 'utf8'); await handle.sync() } finally { await handle.close() }
  return path
}

export const publishGovernedTarget = async ({
  prepared, expectedDigest, lease, afterBoundary, revalidateTarget = async () => {},
}) => {
  const temporary = await writeTemporary(prepared, lease.owner.token)
  try {
    await afterBoundary('temporary-file-fsynced')
    await lease.assertOwned()
    await revalidateTarget()
    await afterBoundary('before-target-replace')
    await lease.assertOwned()
    await revalidateTarget()
    const observed = await readTargetDigest(prepared)
    if (observed === prepared.resulting_digest) return false
    if (observed !== expectedDigest) {
      failure('APPLY_WRITE_CONFLICT', 'Governed target changed before atomic publication', {
        observed_digest: observed, base_digest: expectedDigest,
        resulting_digest: prepared.resulting_digest,
      })
    }
    await afterBoundary('after-target-digest-validation')
    await lease.assertOwned()
    await revalidateTarget()
    if (!replaceIfDigestMatches(prepared, temporary, expectedDigest)) return false
    await afterBoundary('renamed')
    await syncDirectory(dirname(prepared.target_file))
    await afterBoundary('target-directory-fsynced')
    return true
  } finally {
    if (await removeDurable(temporary)) await lease.assertOwned()
  }
}

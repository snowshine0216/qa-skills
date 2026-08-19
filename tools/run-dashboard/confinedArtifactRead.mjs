// Artifact bytes are served from a no-follow descriptor, not from a path after
// a separate realpath check. Canonicalize the run root first, resolve the leaf
// through a realpath'd parent (so macOS `/var` vs `/private/var` stays in-run),
// then confirm the opened fd is still that in-run file.
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readlinkSync,
  realpathSync,
} from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'

const refuse = (reason) => ({ ok: false, reason })
const closeQuietly = (fd) => {
  try { closeSync(fd) } catch { /* already closed */ }
}

function nofollowReadFlags() {
  const { O_RDONLY, O_NOFOLLOW } = constants
  return O_NOFOLLOW ? O_RDONLY | O_NOFOLLOW : null
}

function insideRoot(root, target) {
  return typeof target === 'string' && (target === root || target.startsWith(root + sep))
}

function mapOpenError(error) {
  return ['ENOENT', 'ENOTDIR'].includes(error?.code) ? 'missing' : 'outside'
}

function descriptorPath(fd) {
  const mac = `/dev/fd/${fd}`
  try {
    const real = realpathSync(mac)
    if (real !== mac && !real.endsWith(`${sep}fd${sep}${fd}`)) return real
  } catch { /* try Linux */ }
  try {
    const linked = readlinkSync(`/proc/self/fd/${fd}`).replace(/ \(deleted\)$/, '')
    if (linked.startsWith(sep)) return realpathSync(linked)
  } catch { /* fail closed below */ }
  return null
}

function resolveConfinedLeaf(root, requested) {
  const candidate = resolve(root, requested)
  let parent
  try {
    parent = realpathSync(dirname(candidate))
  } catch {
    // Parent is not on disk. A traversal that resolved outside the run is
    // still an outside attempt (403) — 404 would hide it as "no such file".
    return insideRoot(root, candidate) ? refuse('missing') : refuse('outside')
  }
  const leaf = join(parent, basename(candidate))
  if (!insideRoot(root, leaf)) return refuse('outside')
  return { ok: true, leaf }
}

function sameFile(fdInfo, named) {
  return !named.isSymbolicLink() && named.isFile() && named.dev === fdInfo.dev && named.ino === fdInfo.ino
}

function verifyOpenedFd(fd, root, leaf) {
  const info = fstatSync(fd)
  if (!info.isFile()) return refuse('missing')
  const openedPath = descriptorPath(fd) ?? leaf
  if (!insideRoot(root, openedPath)) return refuse('outside')
  try {
    if (!sameFile(info, lstatSync(leaf))) return refuse('outside')
  } catch {
    return refuse('outside')
  }
  return { ok: true, fd, servedPath: openedPath, size: info.size }
}

export function openConfinedArtifact({ runDir, requested }) {
  const flags = nofollowReadFlags()
  if (!flags) return refuse('outside')
  if (typeof runDir !== 'string' || !runDir || typeof requested !== 'string' || !requested) {
    return refuse('outside')
  }
  let root
  try { root = realpathSync(runDir) } catch { return refuse('missing') }
  const leaf = resolveConfinedLeaf(root, requested)
  if (!leaf.ok) return leaf
  let fd
  try {
    fd = openSync(leaf.leaf, flags)
  } catch (error) {
    return refuse(mapOpenError(error))
  }
  try {
    const verified = verifyOpenedFd(fd, root, leaf.leaf)
    if (!verified.ok) closeQuietly(fd)
    return verified
  } catch {
    closeQuietly(fd)
    return refuse('outside')
  }
}

export function readOpenedArtifact(opened) {
  return readFileSync(opened.fd)
}

export function closeOpenedArtifact(opened) {
  if (opened && typeof opened.fd === 'number') closeQuietly(opened.fd)
}

export function readConfinedArtifact({ runDir, requested, maxBytes }) {
  const opened = openConfinedArtifact({ runDir, requested })
  if (!opened.ok) return opened
  try {
    if (Number.isFinite(maxBytes) && opened.size > maxBytes) {
      return { ok: false, reason: 'too_large', size: opened.size, servedPath: opened.servedPath }
    }
    return { ok: true, bytes: readOpenedArtifact(opened), servedPath: opened.servedPath, size: opened.size }
  } finally {
    closeOpenedArtifact(opened)
  }
}

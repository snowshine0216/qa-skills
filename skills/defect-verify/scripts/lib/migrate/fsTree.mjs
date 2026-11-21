// Filesystem reads for the migration: tree snapshots (no symlink following), sha256, worktree discovery.
import { createHash } from 'node:crypto'
import { closeSync, existsSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs'
import { join, relative } from 'node:path'

const CHUNK = 1 << 20
const RUNTIME_DIRS = ['.claude', '.codex', '.grok']

export const hashFile = (path) => {
  const hash = createHash('sha256')
  const buf = Buffer.allocUnsafe(CHUNK)
  const fd = openSync(path, 'r')
  try {
    let n
    while ((n = readSync(fd, buf, 0, CHUNK, null)) > 0) hash.update(buf.subarray(0, n))
  } finally {
    closeSync(fd)
  }
  return hash.digest('hex')
}

const lstatOrNull = (path) => {
  try {
    return lstatSync(path)
  } catch {
    return null
  }
}

const fileEntry = (root, path, st) => ({ rel: relative(root, path), size: st.size, mtimeMs: st.mtimeMs, sha256: hashFile(path) })

// Returns { entries, skipped } for everything under dir; symlinks and special files are skipped and reported.
const walk = (root, dir) =>
  readdirSync(dir, { withFileTypes: true }).reduce((acc, dirent) => {
    const path = join(dir, dirent.name)
    if (dirent.isSymbolicLink()) return { ...acc, skipped: [...acc.skipped, { path, reason: 'symlink' }] }
    if (dirent.isDirectory()) {
      const sub = walk(root, path)
      return { entries: [...acc.entries, ...sub.entries], skipped: [...acc.skipped, ...sub.skipped] }
    }
    if (!dirent.isFile()) return { ...acc, skipped: [...acc.skipped, { path, reason: 'not a regular file' }] }
    return { ...acc, entries: [...acc.entries, fileEntry(root, path, lstatSync(path))] }
  }, { entries: [], skipped: [] })

const snapshotRoot = (root) => {
  const st = lstatOrNull(root)
  if (!st) return { entries: null, skipped: [] }
  if (st.isSymbolicLink()) return { entries: null, skipped: [{ path: root, reason: 'symlink' }] }
  if (!st.isDirectory()) return { entries: null, skipped: [] }
  return walk(root, root)
}

// trees: { [absRoot]: [{ rel, size, mtimeMs, sha256 }] } for every root that exists as a real directory.
export const snapshotTrees = (roots) =>
  roots.reduce((acc, root) => {
    const { entries, skipped } = snapshotRoot(root)
    const sorted = entries && [...entries].sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
    return {
      trees: sorted ? { ...acc.trees, [root]: sorted } : acc.trees,
      skipped: [...acc.skipped, ...skipped],
    }
  }, { trees: {}, skipped: [] })

const childDirs = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(dir, d.name)).sort()
    : []

export const defaultWorktreeRoots = (mainRoot) => RUNTIME_DIRS.flatMap((rt) => childDirs(join(mainRoot, rt, 'worktrees')))

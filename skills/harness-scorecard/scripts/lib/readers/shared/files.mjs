// I/O: walk a read-only root and read and hash candidate files.
// Symlinks are never followed; nothing under the root is written.
import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const SKIP_DIRS = new Set(['node_modules', '.git', '.playwright-cli'])
const MAX_DEPTH = 4

export const walkFiles = (root, dir = root, depth = 0) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isSymbolicLink()) return []
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) return depth < MAX_DEPTH && !SKIP_DIRS.has(entry.name) ? walkFiles(root, abs, depth + 1) : []
    return entry.isFile() ? [relative(root, abs)] : []
  })

const MAX_CANDIDATE_BYTES = 20 * 1024 * 1024

// Regular files only, never through a symlink, under a size cap; read via one descriptor so the
// file checked is the file read. Throws CANDIDATE_NOT_REGULAR or CANDIDATE_TOO_LARGE.
export const readCandidate = (abs, { maxBytes = MAX_CANDIDATE_BYTES } = {}) => {
  if (lstatSync(abs).isSymbolicLink()) throw new Error('CANDIDATE_NOT_REGULAR')
  const fd = openSync(abs, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile()) throw new Error('CANDIDATE_NOT_REGULAR')
    if (stat.size > maxBytes) throw new Error('CANDIDATE_TOO_LARGE')
    const text = readFileSync(fd, 'utf8')
    return { text, hash: `sha256:${createHash('sha256').update(text).digest('hex')}` }
  } finally {
    closeSync(fd)
  }
}

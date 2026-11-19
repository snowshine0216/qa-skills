// I/O: walk ~/Work/qa-runs, read and hash candidate files, and expand review-bearing archives.
// Symlinks are never followed; nothing under the root is written.
import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { execFileSync } from 'node:child_process'
import { classifyFile } from './classify.mjs'
import { extractArchive } from './archives.mjs'

const SKIP_DIRS = new Set(['node_modules', '.git', '.playwright-cli'])
const MAX_DEPTH = 4
const NOT_REVIEW = new Set(['ignore', 'archive', 'verification-report', 'helper', 'areview-publish-copy'])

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

const LIST_TIMEOUT_MS = 2 * 60 * 1000
const archiveNames = (abs) => execFileSync('tar', ['-tzf', abs], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: LIST_TIMEOUT_MS }).split('\n').filter(Boolean)

const isReviewMember = (ref) => !NOT_REVIEW.has(classifyFile(ref))

// wanted(memberRef): extract only when some member is wanted (default: a review-bearing file).
// → { members: [{ ref, abs }], outcome: 'extracted'|'reused'|'noReviewFiles'|'rejected', reason }
export const expandArchive = (root, rel, extractRoot, wanted = isReviewMember) => {
  const abs = join(root, rel)
  try {
    if (!archiveNames(abs).some((name) => wanted(`${rel}!${name}`))) return { members: [], outcome: 'noReviewFiles' }
  } catch (error) {
    return { members: [], outcome: 'rejected', reason: `TAR_LIST_FAILED:${String(error.message).split('\n')[0]}` }
  }
  const result = extractArchive(abs, { root: extractRoot })
  if (!result.ok) return { members: [], outcome: 'rejected', reason: result.reasons[0] }
  const members = walkFiles(result.dir).filter((inner) => inner !== '.complete').map((inner) => ({ ref: `${rel}!./${inner}`, abs: join(result.dir, inner) }))
  return { members, outcome: result.reused ? 'reused' : 'extracted' }
}

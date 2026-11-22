// I/O: expand review-bearing ~/Work/qa-runs archives. Walking and reading candidate files lives in
// readers/shared/files.mjs. Symlinks are never followed; nothing under the root is written.
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { classifyFile } from './classify.mjs'
import { extractArchive } from './archives.mjs'
import { walkFiles } from '../shared/files.mjs'

const NOT_REVIEW = new Set(['ignore', 'archive', 'verification-report', 'helper', 'areview-publish-copy'])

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

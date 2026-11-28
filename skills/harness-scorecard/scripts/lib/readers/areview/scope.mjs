import { lstatSync, realpathSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { AREVIEW_OUTPUT_DIR } from '../../../../../../lib/qa-review/dataRoot.mjs'

export const reviewRootOf = (mainRoot) => resolve(mainRoot, AREVIEW_OUTPUT_DIR)

/** Keep the path in the primary checkout, with no links below that checkout. */
export const requireReviewPath = (mainRoot, path) => {
  const root = reviewRootOf(mainRoot)
  const candidate = resolve(path)
  if (candidate !== root && !candidate.startsWith(root + sep)) throw new Error('CANDIDATE_OUTSIDE_REVIEW_ROOT')
  const expected = join(realpathSync(mainRoot), relative(mainRoot, candidate))
  if (realpathSync(candidate) !== expected) throw new Error('CANDIDATE_OUTSIDE_REVIEW_ROOT')
}

export const hasReviewRoot = (mainRoot) => {
  try {
    const root = reviewRootOf(mainRoot)
    requireReviewPath(mainRoot, root)
    return lstatSync(root).isDirectory()
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code) || error.message === 'CANDIDATE_OUTSIDE_REVIEW_ROOT') return false
    throw error
  }
}

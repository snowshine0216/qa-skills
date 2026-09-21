// I/O: credential-free name-only diff of the WDIO worktree vs origin/${base}.
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { readChangedOperations } from '../../../../../lib/wdio/changedOperations.mjs'
import { AUTHOR_DIFF_FILENAME, authorDiffPath } from './artifactPaths.mjs'

export { AUTHOR_DIFF_FILENAME, authorDiffPath }

// Measured worktree diff budget retained at the author I/O boundary.
const WORKTREE_ADD_TIMEOUT_MS = 8000

export function readAuthorChangedPaths(worktreePath, base) {
  const result = readChangedOperations({
    worktreePath,
    baseRef: `origin/${base}`,
    timeoutMs: WORKTREE_ADD_TIMEOUT_MS,
  })
  if (!result.ok) throw new Error(result.errors.join('; '))
  return result.changes.map(({ path }) => path)
}

export async function writeAuthorDiff({ worktreePath, runDir, base } = {}) {
  if (!String(base ?? '').trim()) throw new Error('base is required')
  const path = authorDiffPath(runDir)
  const names = readAuthorChangedPaths(worktreePath, base)
  const text = names.length ? `${names.join('\n')}\n` : ''
  await writeFileAtomic(path, text)
  return { path, text }
}

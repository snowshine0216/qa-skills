// I/O: credential-free name-only diff of the WDIO worktree vs origin/${base}.
import { execFileSync } from 'node:child_process'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { AUTHOR_DIFF_FILENAME, authorDiffPath } from './artifactPaths.mjs'

export { AUTHOR_DIFF_FILENAME, authorDiffPath }

// MEASURED 2026-08-24: Documents web-dossier 18537 files, git worktree add 2.083s idle,
// origin HEAD unmoved. 8000 is ~3.8x that idle sample.
const WORKTREE_ADD_TIMEOUT_MS = 8000

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', timeout: WORKTREE_ADD_TIMEOUT_MS }).trim()
}

function nameLines(worktreePath, base) {
  const diff = git(worktreePath, ['diff', '--name-only', `origin/${base}`])
  const untracked = git(worktreePath, ['ls-files', '--others', '--exclude-standard'])
  return [...new Set(`${diff}\n${untracked}`.split('\n').map((line) => line.trim()).filter(Boolean))]
    .sort()
}

export async function writeAuthorDiff({ worktreePath, runDir, base } = {}) {
  if (!String(base ?? '').trim()) throw new Error('base is required')
  const path = authorDiffPath(runDir)
  const names = nameLines(worktreePath, base)
  const text = names.length ? `${names.join('\n')}\n` : ''
  await writeFileAtomic(path, text)
  return { path, text }
}

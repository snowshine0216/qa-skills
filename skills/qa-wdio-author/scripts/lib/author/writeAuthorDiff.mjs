// I/O: credential-free name-only diff of the WDIO worktree vs origin/m2021.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'

export const AUTHOR_DIFF_FILENAME = 'author-diff.txt'
// MEASURED 2026-08-24: Documents web-dossier 18537 files, git worktree add 2.083s idle,
// origin HEAD unmoved. 8000 is ~3.8x that idle sample.
const WORKTREE_ADD_TIMEOUT_MS = 8000

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', timeout: WORKTREE_ADD_TIMEOUT_MS }).trim()
}

function nameLines(worktreePath) {
  const diff = git(worktreePath, ['diff', '--name-only', 'origin/m2021'])
  const untracked = git(worktreePath, ['ls-files', '--others', '--exclude-standard'])
  return [...new Set(`${diff}\n${untracked}`.split('\n').map((line) => line.trim()).filter(Boolean))]
    .sort()
}

export function authorDiffPath(runDir) {
  return join(runDir, AUTHOR_DIFF_FILENAME)
}

export async function writeAuthorDiff({ worktreePath, runDir } = {}) {
  const path = authorDiffPath(runDir)
  const names = nameLines(worktreePath)
  const text = names.length ? `${names.join('\n')}\n` : ''
  await writeFileAtomic(path, text)
  return { path, text }
}

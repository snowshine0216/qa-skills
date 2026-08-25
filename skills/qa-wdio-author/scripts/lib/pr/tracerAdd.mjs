// I/O: tracer paths that exist in the worktree (skip missing; never add extras).
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { WDIO_TRACER_PATHS } from '../author/paths.mjs'
import { WDIO_BRANCH } from '../plan/authoringTargets.mjs'
import { runGit } from './prBinaries.mjs'
import { PR_TITLE } from './prConstants.mjs'

export function existingTracerPaths(worktreePath) {
  return WDIO_TRACER_PATHS.filter((relative) => existsSync(join(worktreePath, relative)))
}

export function addCommitPush(env, worktreePath) {
  const paths = existingTracerPaths(worktreePath)
  if (paths.length > 0) runGit(env, worktreePath, ['add', '--', ...paths])
  const status = runGit(env, worktreePath, ['status', '--porcelain'])
  if (String(status.stdout || '').trim()) {
    runGit(env, worktreePath, ['commit', '-m', PR_TITLE])
  }
  runGit(env, worktreePath, ['push', '-u', 'origin', WDIO_BRANCH])
}

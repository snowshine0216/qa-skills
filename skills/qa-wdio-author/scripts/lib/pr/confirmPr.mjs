// I/O: add tracer paths, commit, push, open or reuse the web-dossier PR.
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { WDIO_BRANCH } from '../plan/authoringTargets.mjs'
import { addCommitPush } from './tracerAdd.mjs'
import { openPullRequest } from './openPullRequest.mjs'
import { resolveGhBin, resolveGitBin } from './prBinaries.mjs'
import { PR_BASE, PR_TITLE } from './prConstants.mjs'

export async function confirmPr({ worktreePath, runDir, env }) {
  resolveGitBin(env)
  resolveGhBin(env)
  addCommitPush(env, worktreePath)
  const url = openPullRequest(env, worktreePath)
  const record = {
    url,
    title: PR_TITLE,
    base: PR_BASE,
    branch: WDIO_BRANCH,
    head: WDIO_BRANCH,
    assignee: null,
  }
  const receiptPath = join(runDir, 'pr.json')
  await writeJsonAtomic(receiptPath, record)
  return { ...record, receiptPath }
}

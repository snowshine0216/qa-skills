// I/O: reuse an existing PR URL or create one. Never --assignee.
import { WDIO_BRANCH } from '../plan/authoringTargets.mjs'
import { parsePrUrl } from './parsePrUrl.mjs'
import { PR_BASE, PR_BODY, PR_REPO, PR_TITLE } from './prConstants.mjs'
import { PrError } from './prError.mjs'
import { runGh } from './prBinaries.mjs'

function listPrUrl(env, cwd) {
  const result = runGh(env, cwd, [
    'pr', 'list',
    '--repo', PR_REPO,
    '--head', WDIO_BRANCH,
    '--json', 'url',
    '--jq', '.[0].url',
  ], { allowFail: true })
  return parsePrUrl(result.stdout)
}

function createPrUrl(env, cwd) {
  const result = runGh(env, cwd, [
    'pr', 'create',
    '--repo', PR_REPO,
    '--base', PR_BASE,
    '--head', WDIO_BRANCH,
    '--title', PR_TITLE,
    '--body', PR_BODY,
  ], { allowFail: true })
  if (result.status === 0) return parsePrUrl(result.stdout)
  return ''
}

export function openPullRequest(env, worktreePath) {
  const listed = listPrUrl(env, worktreePath)
  if (listed) return listed
  const created = createPrUrl(env, worktreePath)
  if (created) return created
  const again = listPrUrl(env, worktreePath)
  if (again) return again
  throw new PrError('gh pr create did not yield a URL')
}

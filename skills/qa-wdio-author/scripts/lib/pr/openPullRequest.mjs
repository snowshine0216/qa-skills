// I/O: reuse an existing PR URL or create one. Never --assignee. Never merge.
import { parsePrUrl } from './parsePrUrl.mjs'
import { PrError } from './prError.mjs'
import { runGh } from './prBinaries.mjs'

function listPrUrl(env, cwd, identity) {
  const result = runGh(env, cwd, [
    'pr', 'list',
    '--repo', identity.repository,
    '--head', identity.head,
    '--json', 'url',
    '--jq', '.[0].url',
  ], { allowFail: true })
  return parsePrUrl(result.stdout)
}

function createPrUrl(env, cwd, identity) {
  const result = runGh(env, cwd, [
    'pr', 'create',
    '--repo', identity.repository,
    '--base', identity.base,
    '--head', identity.head,
    '--title', identity.title,
    '--body', identity.body,
  ], { allowFail: true })
  if (result.status === 0) return parsePrUrl(result.stdout)
  return ''
}

function editPrBody(env, cwd, identity) {
  runGh(env, cwd, [
    'pr', 'edit',
    '--repo', identity.repository,
    '--body', identity.body,
  ], { allowFail: true })
}

export function openPullRequest(env, worktreePath, identity) {
  const listed = listPrUrl(env, worktreePath, identity)
  if (listed) {
    editPrBody(env, worktreePath, identity)
    return listed
  }
  const created = createPrUrl(env, worktreePath, identity)
  if (created) return created
  const again = listPrUrl(env, worktreePath, identity)
  if (again) return again
  throw new PrError('gh pr create did not yield a URL')
}

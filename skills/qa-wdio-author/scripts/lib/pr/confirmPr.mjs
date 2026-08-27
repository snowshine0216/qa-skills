// I/O: add declared paths, commit, push, open or reuse the contract PR.
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { addCommitPush } from './addCommitPush.mjs'
import { openPullRequest } from './openPullRequest.mjs'
import { prIdentity } from './prIdentity.mjs'
import { resolveGhBin, resolveGitBin } from './prBinaries.mjs'

export async function confirmPr({ worktreePath, runDir, env, contract }) {
  resolveGitBin(env)
  resolveGhBin(env)
  const identity = prIdentity(contract)
  addCommitPush(env, worktreePath, identity, contract)
  const url = openPullRequest(env, worktreePath, identity)
  const record = {
    url,
    title: identity.title,
    base: identity.base,
    head: identity.head,
    repository: identity.repository,
    branch: identity.head,
    assignee: null,
  }
  const receiptPath = join(runDir, 'pr.json')
  await writeJsonAtomic(receiptPath, record)
  return { ...record, receiptPath }
}

// I/O: add declared paths, commit, push, open or reuse the contract PR.
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { commitDeclaredChanges, pushHead } from './addCommitPush.mjs'
import { openPullRequest } from './openPullRequest.mjs'
import { prIdentity } from './prIdentity.mjs'
import { resolveGhBin, resolveGitBin } from './prBinaries.mjs'
import { readAuthorChangedPaths } from '../author/writeAuthorDiff.mjs'
import { verifyCurrentPolicy } from '../policy/currentPolicy.mjs'
import { PrError } from './prError.mjs'

export async function confirmPr({
  worktreePath,
  runDir,
  env,
  contract,
  task,
  verifyPolicyFn = verifyCurrentPolicy,
  changedPathsFn = readAuthorChangedPaths,
}) {
  resolveGitBin(env)
  resolveGhBin(env)
  const changedPaths = changedPathsFn(worktreePath, contract.base)
  const initialPolicy = await verifyPolicyFn({
    worktreePath,
    runDir,
    contract,
    task,
    changedPaths,
  })
  if (!initialPolicy.ok) throw new PrError(initialPolicy.errors.join('; '))
  const identity = prIdentity(contract)
  commitDeclaredChanges(env, worktreePath, identity, contract)
  const committedPaths = changedPathsFn(worktreePath, contract.base)
  const policy = await verifyPolicyFn({
    worktreePath,
    runDir,
    contract,
    task,
    changedPaths: committedPaths,
    sourceMode: 'revision',
    baseRef: `origin/${contract.base}`,
    headRef: 'HEAD',
  })
  if (!policy.ok) throw new PrError(policy.errors.join('; '))
  pushHead(env, worktreePath, identity)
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
  return { ...record, receiptPath, policy }
}

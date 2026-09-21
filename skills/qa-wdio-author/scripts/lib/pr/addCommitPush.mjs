// I/O: git-add contract-declared paths that exist, commit when dirty, push head.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { runGit } from './prBinaries.mjs'

function present(value) {
  return String(value ?? '').trim()
}

export function declaredAddPaths(contract) {
  const declared = (Array.isArray(contract?.declared_changes) ? contract.declared_changes : [])
    .map((row) => present(row?.path))
    .filter(Boolean)
  const config = present(contract?.config_path)
  const specs = (Array.isArray(contract?.spec_paths) ? contract.spec_paths : [])
    .map((path) => present(path))
    .filter(Boolean)
  return [...new Set([...declared, ...(config ? [config] : []), ...specs])]
}

export function existingDeclaredPaths(worktreePath, contract) {
  return declaredAddPaths(contract).filter((relative) => existsSync(join(worktreePath, relative)))
}

function pendingAddPaths(env, worktreePath, contract) {
  const deletions = new Set(
    (Array.isArray(contract?.declared_changes) ? contract.declared_changes : [])
      .filter((change) => change?.action === 'delete')
      .map((change) => present(change.path)),
  )
  return declaredAddPaths(contract).filter((relative) => {
    if (!deletions.has(relative) || existsSync(join(worktreePath, relative))) return true
    const tracked = runGit(env, worktreePath, ['cat-file', '-e', `HEAD:${relative}`], {
      allowFail: true,
    })
    return tracked.status === 0
  })
}

export function addCommitPush(env, worktreePath, identity, contract) {
  commitDeclaredChanges(env, worktreePath, identity, contract)
  pushHead(env, worktreePath, identity)
}

export function commitDeclaredChanges(env, worktreePath, identity, contract) {
  const paths = pendingAddPaths(env, worktreePath, contract)
  if (paths.length > 0) runGit(env, worktreePath, ['add', '-A', '--', ...paths])
  const status = runGit(env, worktreePath, ['status', '--porcelain'])
  if (String(status.stdout || '').trim()) {
    runGit(env, worktreePath, ['commit', '-m', identity.title])
  }
}

export function pushHead(env, worktreePath, identity) {
  runGit(env, worktreePath, ['push', '-u', 'origin', identity.head])
}

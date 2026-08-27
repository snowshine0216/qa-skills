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

export function addCommitPush(env, worktreePath, identity, contract) {
  const paths = existingDeclaredPaths(worktreePath, contract)
  if (paths.length > 0) runGit(env, worktreePath, ['add', '--', ...paths])
  const status = runGit(env, worktreePath, ['status', '--porcelain'])
  if (String(status.stdout || '').trim()) {
    runGit(env, worktreePath, ['commit', '-m', identity.title])
  }
  runGit(env, worktreePath, ['push', '-u', 'origin', identity.head])
}

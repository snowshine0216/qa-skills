// I/O: read the contract spec_paths from the authored worktree and report the
// specs that depend on the run credentials. Fails closed: a spec that cannot be
// read cannot be shown to pin its users.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readsRunCredentials } from './runCredentials.mjs'

const UNREADABLE = 'unreadable in the worktree'
const READS = 'reads run credentials'

async function specUse(worktreePath, path) {
  if (!worktreePath) return { path, reason: UNREADABLE }
  try {
    const source = await readFile(join(worktreePath, path), 'utf8')
    return readsRunCredentials(source) ? { path, reason: READS } : null
  } catch {
    return { path, reason: UNREADABLE }
  }
}

export async function collectCredentialSpecs({ worktreePath, specPaths } = {}) {
  const paths = Array.isArray(specPaths) ? specPaths : []
  const root = String(worktreePath ?? '').trim()
  const uses = await Promise.all(paths.map((path) => specUse(root, path)))
  return uses.filter(Boolean)
}

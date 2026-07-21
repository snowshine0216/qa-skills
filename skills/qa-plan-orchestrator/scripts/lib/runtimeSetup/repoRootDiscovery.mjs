// Repo-root discovery by marker file (Batch 4 extraction from runtimeEnv.mjs). Walks up from
// a start directory looking for .git/package.json/AGENTS.md to find the enclosing repo root —
// used to locate the jira-cli script candidate under skills/jira-cli/scripts/.
import { access, constants } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

async function hasRepoMarkers(dir) {
  const markers = ['.git', 'package.json', 'AGENTS.md']
  for (const marker of markers) {
    try {
      await access(join(dir, marker), constants.F_OK)
      return true
    } catch {
      // ignored
    }
  }
  return false
}

export async function findRepoRoot(startDir) {
  let current = resolve(startDir)
  while (current !== dirname(current)) {
    if (await hasRepoMarkers(current)) return current
    current = dirname(current)
  }
  return null
}

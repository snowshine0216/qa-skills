// Finds the nearest `.claude/agents` directory at or above the working
// directory and returns a reader for its agent files. A cc-magpie session
// started outside such a project gets no agent overrides.

import { dirname, join } from 'node:path'

function findAgentsDir(cwd, existsImpl) {
  const candidate = join(cwd, '.claude', 'agents')
  if (existsImpl(candidate)) return candidate
  const parent = dirname(cwd)
  return parent === cwd ? null : findAgentsDir(parent, existsImpl)
}

function readOrNull(readFileImpl, path) {
  try {
    return readFileImpl(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

export function projectAgentReader({ cwd, existsImpl, readFileImpl }) {
  const dir = findAgentsDir(cwd, existsImpl)
  if (!dir) return () => null
  return (agent) => readOrNull(readFileImpl, join(dir, `${agent}.agent.md`))
}

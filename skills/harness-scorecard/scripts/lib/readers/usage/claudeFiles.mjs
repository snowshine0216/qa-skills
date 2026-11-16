// Claude Code session logs on disk (SPEC-stage-2-receipts §4.2). I/O only.
// Logs live at <projectsRoot>/<project-dir>/<session-id>.jsonl. Subagent logs under
// <project-dir>/<session-id>/subagents/ carry no cost-state and are never read.
import { createReadStream, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { isSafeSessionId } from './values.mjs'

const MARKER = '"type":"cost-state"'

export { isSafeSessionId }

const projectDirs = (projectsRoot) => {
  try {
    return readdirSync(projectsRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
  } catch {
    return []
  }
}

const isFile = (path) => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

export const findClaudeLog = (projectsRoot, sessionId) => {
  if (!isSafeSessionId(sessionId)) return null
  const candidates = projectDirs(projectsRoot).map((dir) => join(projectsRoot, dir, `${sessionId}.jsonl`))
  return candidates.find(isFile) ?? null
}

// Streams the log line by line; every line without the cost-state marker is dropped at once.
export const costStateLines = async (path) => {
  const lines = createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity })
  const kept = []
  for await (const line of lines) {
    if (line.includes(MARKER)) kept.push(line)
  }
  return kept
}

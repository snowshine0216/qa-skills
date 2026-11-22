// Claude Code session logs on disk (SPEC-stage-2-receipts §4.2). I/O only.
// Logs live at <projectsRoot>/<project-dir>/<session-id>.jsonl. Subagent logs under
// <project-dir>/<session-id>/subagents/ carry no cost-state and are never read. Besides the
// cost-state lines only the first assistant line is kept: its time is when the session's usage
// began (claude.mjs reads nothing else from it).
import { createReadStream, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { isSafeSessionId } from './values.mjs'

const MARKER = '"type":"cost-state"'
const ASSISTANT = '"type":"assistant"'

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

// Streams the log line by line; every other line is dropped at once.
export const costStateLines = async (path) => {
  const lines = createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity })
  const kept = []
  let assistantSeen = false
  for await (const line of lines) {
    const firstAssistant = !assistantSeen && line.includes(ASSISTANT)
    if (firstAssistant) assistantSeen = true
    if (line.includes(MARKER) || firstAssistant) kept.push(line)
  }
  return kept
}

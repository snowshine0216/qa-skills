// Claude Code session logs on disk (SPEC-stage-2-receipts §4.2). I/O only.
// Logs live at <projectsRoot>/<project-dir>/<session-id>.jsonl. Subagent logs under
// <project-dir>/<session-id>/subagents/ carry no cost-state and are never read. Besides the
// cost-state lines only the first assistant line is kept: its time is when the session's usage
// began (claude.mjs reads nothing else from it). A log is checked with lstat and opened with
// O_NOFOLLOW, so a symlinked transcript is never followed: locateClaudeLog reports it as refused
// (TRANSCRIPT_SYMLINK) and the reading says so instead of reading through the link.
import { constants, createReadStream, lstatSync, readdirSync } from 'node:fs'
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

export const TRANSCRIPT_SYMLINK = 'TRANSCRIPT_SYMLINK'

// 'file' | 'link' | null (missing, a directory, unreadable).
const kindOf = (path) => {
  try {
    const stat = lstatSync(path)
    if (stat.isSymbolicLink()) return 'link'
    return stat.isFile() ? 'file' : null
  } catch {
    return null
  }
}

const firstLog = (projectsRoot, sessionId) => {
  if (!isSafeSessionId(sessionId)) return null
  return projectDirs(projectsRoot)
    .map((dir) => join(projectsRoot, dir, `${sessionId}.jsonl`))
    .map((path) => ({ path, kind: kindOf(path) }))
    .find((c) => c.kind !== null) ?? null
}

// → the log's path, { refused: 'TRANSCRIPT_SYMLINK' } for a symlinked log, or null.
export const locateClaudeLog = (projectsRoot, sessionId) => {
  const found = firstLog(projectsRoot, sessionId)
  if (!found) return null
  return found.kind === 'link' ? { refused: TRANSCRIPT_SYMLINK } : found.path
}

// A regular log's path, or null: a symlinked log is never returned.
export const findClaudeLog = (projectsRoot, sessionId) => {
  const found = locateClaudeLog(projectsRoot, sessionId)
  return typeof found === 'string' ? found : null
}

// Streams the log line by line; every other line is dropped at once.
export const costStateLines = async (path) => {
  const input = createReadStream(path, { encoding: 'utf8', flags: constants.O_RDONLY | constants.O_NOFOLLOW })
  const lines = createInterface({ input, crlfDelay: Infinity })
  const kept = []
  let assistantSeen = false
  for await (const line of lines) {
    const firstAssistant = !assistantSeen && line.includes(ASSISTANT)
    if (firstAssistant) assistantSeen = true
    if (line.includes(MARKER) || firstAssistant) kept.push(line)
  }
  return kept
}

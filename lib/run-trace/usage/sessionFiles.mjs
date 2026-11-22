// Claude Code transcript locator — the I/O boundary.
//
// For a session id, finds <projectsDir>/<proj>/<sessionId>.jsonl and the
// subagent transcripts <projectsDir>/<proj>/<sessionId>/subagents/agent-<id>.jsonl,
// each with agentType and model from its sibling agent-<id>.meta.json. Only paths
// and those two ids are returned; transcripts are read by the caller via readLines
// (transcriptRead.mjs: capped, never through a symlink). Below projectsDir no symlink is followed:
// a symlinked project or subagents folder is skipped, and a symlinked transcript is located so
// that its read reports TRANSCRIPT_SYMLINK. projectsDir = env.CLAUDE_PROJECTS_DIR || ~/.claude/projects.
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readTranscriptLines } from './transcriptRead.mjs'

const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/
const SUBAGENT_FILE = /^agent-(.+)\.jsonl$/
const MAX_META_BYTES = 64 * 1024

const lstatOrNull = (path) => {
  try {
    return lstatSync(path)
  } catch {
    return null
  }
}
const isFile = (path) => lstatOrNull(path)?.isFile() === true
const isFileOrLink = (path) => isFile(path) || lstatOrNull(path)?.isSymbolicLink() === true
const isDir = (path) => lstatOrNull(path)?.isDirectory() === true
const isRootDir = (path) => existsSync(path) && statSync(path).isDirectory()
const listDir = (path) => (isDir(path) ? readdirSync(path).sort() : [])
const stringOrNull = (v) => (typeof v === 'string' && v ? v : null)

// Throws ENOENT, or a coded refusal (TRANSCRIPT_SYMLINK, TRANSCRIPT_TOO_LARGE, TRANSCRIPT_NOT_REGULAR).
export const readLines = (path, options) => readTranscriptLines(path, options)

export const isSafeSessionId = (sessionId) => SAFE_ID.test(sessionId ?? '')

export const projectsDirOf = (env) => env?.CLAUDE_PROJECTS_DIR || join(homedir(), '.claude', 'projects')

// Missing, oversized, unreadable or malformed meta -> nulls, never an error.
const readMeta = (path) => {
  try {
    if (!isFile(path) || lstatSync(path).size > MAX_META_BYTES) return {}
    const meta = JSON.parse(readFileSync(path, 'utf8'))
    return meta && typeof meta === 'object' ? meta : {}
  } catch {
    return {}
  }
}

const subagentAt = (dir, file) => {
  const id = SUBAGENT_FILE.exec(file)[1]
  const meta = readMeta(join(dir, `agent-${id}.meta.json`))
  return { id, transcript: join(dir, file), agentType: stringOrNull(meta.agentType), model: stringOrNull(meta.model) }
}

const listSubagents = (projDir, sessionId) => {
  const dir = join(projDir, sessionId, 'subagents')
  return listDir(dir).filter((f) => SUBAGENT_FILE.test(f)).map((f) => subagentAt(dir, f))
}

// -> null | { projDir, mainLog, subagents: [{ id, transcript, agentType, model }] }
export const locateSession = ({ projectsDir, sessionId }) => {
  if (!isSafeSessionId(sessionId)) return null
  const projects = isRootDir(projectsDir) ? readdirSync(projectsDir).sort() : []
  const projDir = projects
    .map((proj) => join(projectsDir, proj))
    .find((dir) => isDir(dir) && isFileOrLink(join(dir, `${sessionId}.jsonl`)))
  if (!projDir) return null
  return { projDir, mainLog: join(projDir, `${sessionId}.jsonl`), subagents: listSubagents(projDir, sessionId) }
}

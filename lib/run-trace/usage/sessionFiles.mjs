// Claude Code transcript locator — the I/O boundary.
//
// For a session id, finds <projectsDir>/<proj>/<sessionId>.jsonl and the
// subagent transcripts <projectsDir>/<proj>/<sessionId>/subagents/agent-<id>.jsonl,
// each with agentType and model from its sibling agent-<id>.meta.json. Only paths
// and those two ids are returned; transcripts are read by the caller via readLines.
// projectsDir = env.CLAUDE_PROJECTS_DIR || ~/.claude/projects.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/
const SUBAGENT_FILE = /^agent-(.+)\.jsonl$/
const MAX_META_BYTES = 64 * 1024

const isFile = (path) => existsSync(path) && statSync(path).isFile()
const isDir = (path) => existsSync(path) && statSync(path).isDirectory()
const listDir = (path) => (isDir(path) ? readdirSync(path).sort() : [])
const stringOrNull = (v) => (typeof v === 'string' && v ? v : null)

export const readLines = (path) => readFileSync(path, 'utf8').split('\n')

export const isSafeSessionId = (sessionId) => SAFE_ID.test(sessionId ?? '')

export const projectsDirOf = (env) => env?.CLAUDE_PROJECTS_DIR || join(homedir(), '.claude', 'projects')

// Missing, oversized, unreadable or malformed meta -> nulls, never an error.
const readMeta = (path) => {
  try {
    if (!isFile(path) || statSync(path).size > MAX_META_BYTES) return {}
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
  const projDir = listDir(projectsDir)
    .map((proj) => join(projectsDir, proj))
    .find((dir) => isFile(join(dir, `${sessionId}.jsonl`)))
  if (!projDir) return null
  return { projDir, mainLog: join(projDir, `${sessionId}.jsonl`), subagents: listSubagents(projDir, sessionId) }
}

// Session-log reader for the cost report — the I/O boundary.
//
// Finds the run's session from its stamp (<RUN_DIR>/receipts/session-*.json) and,
// for Claude Code, reads <projectsDir>/*/<sessionId>.jsonl plus
// <projectsDir>/<proj>/<sessionId>/subagents/agent-*.jsonl. Lines are reduced to
// usage numbers and run-folder booleans right away; no message text is returned.
// projectsDir = env.CLAUDE_PROJECTS_DIR || ~/.claude/projects.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseAssistantUsage, namesRunDir, namesAnyRunDir } from './usageLines.mjs'

const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/
const STAMP_FILE = /^session-.+\.json$/
const SUBAGENT_FILE = /^agent-.+\.jsonl$/
const MAX_STAMP_BYTES = 64 * 1024

const notMeasured = (reason) => ({ measured: false, reason })

const isFile = (path) => existsSync(path) && statSync(path).isFile()
const isDir = (path) => existsSync(path) && statSync(path).isDirectory()
const listDir = (path) => (isDir(path) ? readdirSync(path).sort() : [])
const readLines = (path) => readFileSync(path, 'utf8').split('\n')

const parseStamp = (path) => {
  try {
    if (!isFile(path) || statSync(path).size > MAX_STAMP_BYTES) return null
    const stamp = JSON.parse(readFileSync(path, 'utf8'))
    return stamp && typeof stamp === 'object' && typeof stamp.runtime === 'string' ? stamp : null
  } catch {
    return null
  }
}

const startedAtOf = (stamp) => (typeof stamp.startedAt === 'string' ? stamp.startedAt : '')

// The most recently started session that stamped this run.
const readStamp = (runDir) => {
  const receipts = join(runDir, 'receipts')
  const stamps = listDir(receipts).filter((f) => STAMP_FILE.test(f)).map((f) => parseStamp(join(receipts, f))).filter(Boolean)
  return stamps.reduce((best, s) => (best && startedAtOf(best) >= startedAtOf(s) ? best : s), null)
}

const findMainLog = (projectsDir, sessionId) => listDir(projectsDir)
  .map((proj) => join(projectsDir, proj))
  .find((projDir) => isFile(join(projDir, `${sessionId}.jsonl`))) ?? null

const subagentOf = (path, runDir) => {
  const lines = readLines(path)
  const namesThisRun = namesRunDir(lines, runDir)
  return { namesThisRun, namesOtherRun: namesAnyRunDir(lines) && !namesThisRun, usage: parseAssistantUsage(lines) }
}

const readSubagents = (projDir, sessionId, runDir) => {
  const dir = join(projDir, sessionId, 'subagents')
  return listDir(dir).filter((f) => SUBAGENT_FILE.test(f)).map((f) => subagentOf(join(dir, f), runDir))
}

const claudeUsage = ({ runDir, sessionId, projectsDir }) => {
  if (!SAFE_ID.test(sessionId ?? '')) return { main: notMeasured('stamp session id is not usable'), subagents: [] }
  const projDir = findMainLog(projectsDir, sessionId)
  if (!projDir) return { main: notMeasured(`no Claude session log found for session ${sessionId}`), subagents: [] }
  const usage = parseAssistantUsage(readLines(join(projDir, `${sessionId}.jsonl`)))
  return { main: { measured: true, usage }, subagents: readSubagents(projDir, sessionId, runDir) }
}

const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)

export const projectsDirOf = (env) => env?.CLAUDE_PROJECTS_DIR || join(homedir(), '.claude', 'projects')

export const loadSessionUsage = ({ runDir, env }) => {
  const stamp = readStamp(runDir)
  if (!stamp) return { runtime: 'unknown', sessionId: null, main: notMeasured('no session stamp in receipts/'), subagents: [] }
  const { runtime } = stamp
  const sessionId = typeof stamp.sessionId === 'string' ? stamp.sessionId : null
  const times = { startedAt: isoOrNull(stamp.startedAt), endedAt: isoOrNull(stamp.endedAt) }
  if (runtime !== 'claude') {
    return { runtime, sessionId, ...times, main: notMeasured(`${runtime} session: no token log reader for this runtime`), subagents: [] }
  }
  return { runtime, sessionId, ...times, ...claudeUsage({ runDir, sessionId, projectsDir: projectsDirOf(env) }) }
}

// I/O for a skill's own session cost (SPEC-contract-ext C3). Read-only.
// ownSessionsOf reads <runDir>/receipts/session-*.json (never through a symlink, capped at 64 KB).
// readSessionUsage reads one Claude Code session's transcripts (the same capped readers costSession
// uses) into usage entries, subagent task text and active intervals, for ownCost.mjs to split. Only
// a skill's own end step calls this; the scorecard never does.
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseActiveIntervals } from '../run-trace/usage/activeIntervals.mjs'
import { parseAssistantUsage } from '../run-trace/usage/assistantUsage.mjs'
import { locateSession, projectsDirOf, readLines } from '../run-trace/usage/sessionFiles.mjs'
import { readTranscriptUsage, transcriptSkipCode } from '../run-trace/usage/transcriptRead.mjs'
import { joinEfforts, thinkingEffortOf } from './thinkingEffort.mjs'
import { sessionModelOf } from './sessionModel.mjs'
import { subagentTaskOf } from './transcript.mjs'

const STAMP_FILE = /^session-.+\.json$/
const MAX_STAMP_BYTES = 64 * 1024
const NO_TRANSCRIPT = Object.freeze({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })

const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)

const stampAt = (path) => {
  try {
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size > MAX_STAMP_BYTES) return null
    const s = JSON.parse(readFileSync(path, 'utf8'))
    if (typeof s?.runtime !== 'string' || typeof s?.sessionId !== 'string') return null
    return { skill: typeof s.skill === 'string' ? s.skill : null, runtime: s.runtime, sessionId: s.sessionId, startedAt: isoOrNull(s.startedAt), endedAt: isoOrNull(s.endedAt) }
  } catch {
    return null
  }
}

/** → [{ skill, runtime, sessionId, startedAt, endedAt }] in file-name order; only `skill` when given. */
export const ownSessionsOf = (runDir, { skill } = {}) => {
  const receipts = join(runDir, 'receipts')
  if (!existsSync(receipts) || !lstatSync(receipts).isDirectory()) return []
  return readdirSync(receipts).filter((f) => STAMP_FILE.test(f)).sort()
    .map((f) => stampAt(join(receipts, f))).filter(Boolean)
    .filter((s) => skill === undefined || s.skill === skill)
}

const subagentOf = (located) => {
  const lines = readLines(located.transcript)
  return {
    usage: { id: located.id, agentType: located.agentType, usage: parseAssistantUsage(lines), task: subagentTaskOf(lines) },
    active: parseActiveIntervals(lines), effort: thinkingEffortOf(lines),
  }
}

/**
 * → { transcriptFound: true, main, subagents: [{ id, agentType, usage, task }], active: { main, subagents }, thinkingEffort, sessionModel }
 * or { transcriptFound: false, reason }. thinkingEffort: main then subagents, first-seen order, null when none.
 */
export const readSessionUsage = ({ sessionId, projectsDir = projectsDirOf(process.env), cacheDir } = {}) => {
  try {
    const located = locateSession({ projectsDir, sessionId })
    if (!located) return NO_TRANSCRIPT
    const subs = located.subagents.map(subagentOf)
    const mainLines = readLines(located.mainLog)
    return {
      transcriptFound: true, main: readTranscriptUsage(located.mainLog, { cacheDir }), subagents: subs.map((s) => s.usage),
      active: { main: parseActiveIntervals(mainLines), subagents: subs.map((s) => s.active) },
      thinkingEffort: joinEfforts([thinkingEffortOf(mainLines), ...subs.map((s) => s.effort)]),
      sessionModel: sessionModelOf(mainLines),
    }
  } catch (error) {
    const reason = transcriptSkipCode(error)
    if (reason) return { transcriptFound: false, reason }
    if (error?.code === 'ENOENT') return NO_TRANSCRIPT
    throw error
  }
}

// readSessionLogs: <dataRoot>/output/automation-review/logs/sessions/*.json (scheduled `claude -p` results)
// × registry/schedule-log.jsonl, and for session D its run's handoff/fix/*/fix-session.json
// (SPEC-verify-areview-cost §4.4). I/O edge, read-only, no symlinks, size-capped; the join and placement
// are the pure sessionLogs.mjs. Only plain values leave: the session result text is never kept.
// Other files there (*.err.log, <profile>-fires.jsonl) are not session results and are not counted.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { scheduleLogPath, sessionLogsDir } from '../../../../../../lib/qa-review/dataRoot.mjs'
import { readCandidate } from '../shared/files.mjs'
import { isIsoUtc } from '../usage/values.mjs'
import { readLines } from './files.mjs'
import { joinSessionLogs, placeSession } from './sessionLogs.mjs'

const MAX_SESSION_BYTES = 1024 * 1024
const MAX_FIX_SESSION_BYTES = 64 * 1024

const entries = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return []
    throw error
  }
}

const parseJson = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// One file → { name, value } or { name, problem }.
const readSessionFile = (dir, entry) => {
  if (!entry.isFile()) return { name: entry.name, problem: 'NOT_A_FILE' }
  try {
    const value = parseJson(readCandidate(join(dir, entry.name), { maxBytes: MAX_SESSION_BYTES }).text)
    return value === undefined ? { name: entry.name, problem: 'NOT_JSON' } : { name: entry.name, value }
  } catch (error) {
    return { name: entry.name, problem: /^CANDIDATE_/.test(error.message) ? error.message : 'UNREADABLE' }
  }
}

const scheduleLinesOf = (dataRoot) =>
  (readLines(dataRoot, scheduleLogPath(dataRoot), 'schedule', 'INVALID_SCHEDULE_LINE')?.lines ?? []).filter((l) => l.value).map((l) => l.value)

const readFixSession = (fixDir, name) => {
  try {
    const value = parseJson(readCandidate(join(fixDir, name, 'fix-session.json'), { maxBytes: MAX_FIX_SESSION_BYTES }).text)
    if (!isIsoUtc(value?.startedAt)) return null
    return { slug: name, caseId: typeof value.caseId === 'string' ? value.caseId : null, startedAt: value.startedAt }
  } catch {
    return null
  }
}

// runDir: 'automation-review/<profile>/<folder>' → its fixes [{ slug, caseId, startedAt }].
const fixesOf = (dataRoot, runDir) => {
  const fixDir = join(dataRoot, 'output', ...runDir.split('/'), 'handoff', 'fix')
  return entries(fixDir).filter((e) => e.isDirectory()).map((e) => readFixSession(fixDir, e.name)).filter(Boolean)
}

/** → { sessions: placed scheduled sessions, unmatched: [{ file, reason }], files: session-result files seen }. */
export const readSessionLogs = ({ dataRoot }) => {
  const dir = sessionLogsDir(dataRoot)
  const listed = entries(dir).filter((e) => e.name.endsWith('.json')).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  if (listed.length === 0) return { sessions: [], unmatched: [], files: 0 }
  const { sessions, unmatched } = joinSessionLogs({ files: listed.map((e) => readSessionFile(dir, e)), scheduleLines: scheduleLinesOf(dataRoot) })
  const placed = sessions.map((s) => placeSession(s, s.letter === 'D' ? fixesOf(dataRoot, s.runDir) : []))
  return { sessions: placed, unmatched, files: listed.length }
}

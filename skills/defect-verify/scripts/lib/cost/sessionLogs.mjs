// Session-log reader for the cost report — the I/O boundary.
//
// Finds the run's session from its stamp (<RUN_DIR>/receipts/session-*.json) and,
// for Claude Code, reads the main and subagent transcripts that
// lib/run-trace/usage/sessionFiles.mjs locates. Lines are reduced to usage numbers,
// active intervals ({ ts, ms }, activeIntervals.mjs), api requests ({ ts, model, effort },
// apiRequests.mjs) and run-folder booleans right
// away; no message text is returned. With `names` (e.g. a pilot's sampled keys) each subagent also
// gets `names`: the given strings its first user message holds as whole tokens, nothing else.
// A measured Claude session also has `thinkingEffort` (lib/task-metrics thinkingEffort.mjs): the effort
// levels of the main log, then the subagent logs, in first-seen order; null when none. `sessionModel` is the main
// log's most-seen model (lib/task-metrics sessionModel.mjs), for a run whose own window used no tokens.
// Each subagent has `stage`: the step its first user message marks with DEFECT_VERIFY_STAGE=<step>, or null.
// A forked session (resumed into a new id) is read without the history it copied (forkedSession.mjs), and an open
// stamp ends where another stamp of the folder recorded its end (stampWindow.mjs).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parseAssistantUsage, namesRunDir, namesAnyRunDir, namedInFirstMessage, stageMarkerOf } from '../../../../../lib/run-trace/usage/assistantUsage.mjs'
import { parseActiveIntervals } from '../../../../../lib/run-trace/usage/activeIntervals.mjs'
import { parseApiRequests } from '../../../../../lib/run-trace/usage/apiRequests.mjs'
import { isSafeSessionId, locateSession, projectsDirOf, readLines } from '../../../../../lib/run-trace/usage/sessionFiles.mjs'
import { forkSourcesOf, withoutForkedPrefix } from '../../../../../lib/run-trace/usage/forkedSession.mjs'
import { stampWindowOf } from './stampWindow.mjs'
import { joinEfforts, thinkingEffortOf } from '../../../../../lib/task-metrics/thinkingEffort.mjs'
import { sessionModelOf } from '../../../../../lib/task-metrics/sessionModel.mjs'
import { readCodexSessionUsage } from '../../../../../lib/task-metrics/codexOwnCostIo.mjs'
import { codexHomeOf } from '../../../../../lib/task-metrics/codexFiles.mjs'

const STAMP_FILE = /^session-.+\.json$/
const MAX_STAMP_BYTES = 64 * 1024

const notMeasured = (reason) => ({ measured: false, reason })

const isFile = (path) => existsSync(path) && statSync(path).isFile()
const isDir = (path) => existsSync(path) && statSync(path).isDirectory()
const listDir = (path) => (isDir(path) ? readdirSync(path).sort() : [])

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

// Every stamp of this run, and the most recently started one (the session the run is read from).
const readStamps = (runDir) => {
  const receipts = join(runDir, 'receipts')
  const stamps = listDir(receipts).filter((f) => STAMP_FILE.test(f)).map((f) => parseStamp(join(receipts, f))).filter(Boolean)
  const chosen = stamps.reduce((best, s) => (best && startedAtOf(best) >= startedAtOf(s) ? best : s), null)
  return { chosen, others: stamps.filter((s) => s !== chosen) }
}

// A forked session's main log without the history copied from a source whose own log still exists
// (forkedSession.mjs): that history is the source's usage and is priced there. With the source log
// gone, the copy is the only record of it and is kept.
const ownMainLines = ({ lines, sessionId, projectsDir }) => {
  const sources = forkSourcesOf(lines, sessionId)
  const sourceLogged = sources.length > 0 && sources.every((id) => isSafeSessionId(id) && locateSession({ projectsDir, sessionId: id }))
  return sourceLogged ? withoutForkedPrefix(lines, sessionId) : lines
}

const subagentOf = ({ transcript }, runDir, names) => {
  const lines = readLines(transcript)
  const namesThisRun = namesRunDir(lines, runDir)
  return {
    namesThisRun, namesOtherRun: namesAnyRunDir(lines) && !namesThisRun, usage: parseAssistantUsage(lines), active: parseActiveIntervals(lines),
    effort: thinkingEffortOf(lines), requests: parseApiRequests(lines), stage: stageMarkerOf(lines),
    ...(Array.isArray(names) ? { names: namedInFirstMessage(lines, names) } : {}),
  }
}

const claudeUsage = ({ runDir, sessionId, projectsDir, names }) => {
  if (!isSafeSessionId(sessionId)) return { main: notMeasured('stamp session id is not usable'), subagents: [] }
  const session = locateSession({ projectsDir, sessionId })
  if (!session) return { main: notMeasured(`no Claude session log found for session ${sessionId}`), subagents: [] }
  const lines = ownMainLines({ lines: readLines(session.mainLog), sessionId, projectsDir })
  const subagents = session.subagents.map((s) => subagentOf(s, runDir, names))
  return {
    main: { measured: true, usage: parseAssistantUsage(lines), active: parseActiveIntervals(lines), requests: parseApiRequests(lines) },
    subagents: subagents.map(({ effort: _e, ...s }) => s),
    thinkingEffort: joinEfforts([thinkingEffortOf(lines), ...subagents.map((s) => s.effort)]),
    sessionModel: sessionModelOf(lines),
  }
}

// A Codex session from its own rollouts (lib/task-metrics codexOwnCostIo.mjs), in the Claude shape. Codex writes no
// api-request lines, so requests are []; the step builders then name the session model and effort (stepIdentity).
// A child's task text is the run artifacts it named, so its DEFECT_VERIFY_STAGE marker is not available: it is
// priced on browser-confirm, the default for an unmarked subagent.
const codexUsage = ({ sessionId, codexHome }) => {
  if (!isSafeSessionId(sessionId)) return { main: notMeasured('stamp session id is not usable'), subagents: [] }
  const read = readCodexSessionUsage({ sessionId, codexHome })
  if (!read.transcriptFound) return { main: notMeasured(`no Codex rollout found for session ${sessionId}`), subagents: [] }
  return {
    main: { measured: true, usage: read.main, active: read.active.main, requests: [] },
    subagents: read.subagents.map((s, i) => ({ namesThisRun: true, namesOtherRun: false, usage: s.usage, active: read.active.subagents[i] ?? [], requests: [], stage: null })),
    thinkingEffort: read.thinkingEffort, sessionModel: read.sessionModel,
  }
}

export const loadSessionUsage = ({ runDir, env, names }) => {
  const { chosen: stamp, others } = readStamps(runDir)
  if (!stamp) return { runtime: 'unknown', sessionId: null, main: notMeasured('no session stamp in receipts/'), subagents: [] }
  const { runtime } = stamp
  const sessionId = typeof stamp.sessionId === 'string' ? stamp.sessionId : null
  const times = stampWindowOf(stamp, others)
  if (runtime === 'codex') return { runtime, sessionId, ...times, ...codexUsage({ sessionId, codexHome: codexHomeOf(env) }) }
  if (runtime !== 'claude') {
    return { runtime, sessionId, ...times, main: notMeasured(`${runtime} session: no token log reader for this runtime`), subagents: [] }
  }
  return { runtime, sessionId, ...times, ...claudeUsage({ runDir, sessionId, projectsDir: projectsDirOf(env), names }) }
}

// readUsage: session stamps under output/ + each session's usage reading → one `session-usage` row per
// (runtime, session id), one `usage` receipt (SPEC-stage-2-receipts §4.1–4.2), plus `run-cost` rows
// splitting the sessions of configured skills into their runs' steps (runCost.mjs, SPEC-verify-areview-cost §4.8).
// A Claude session with no cost-state, or one covering only its last process, reads its priced total instead
// (pricedSession.mjs, D1/D9, every skill): from its run-cost split, else from its transcript (sessionPricing.mjs).
// I/O edge: stamps and logs are read-only; only the usage cache is written. The retired Grok bots'
// usage receipts are not read (SPEC-verify-areview-cost §4.2). Scheduled automation-review sessions
// (logs/sessions, §4.4) pay from their session JSON: a stamped session's row gains the schedule facts,
// an unstamped one gets its own rows.
import { dirname } from 'node:path'
import { hasReader, readSession as readCachedSession, settlePriced } from './cache.mjs'
import { readRunCost } from './runCost.mjs'
import { needsPricing, pricedReading } from './pricedSession.mjs'
import { priceSession } from './sessionPricing.mjs'
import { buildSessionRow, groupSessions, notCoveredReading } from './sessionRows.mjs'
import { readStamps } from './stamps.mjs'
import { ADOPTED_SKILLS, isAdoptedStamp, isAdoptedUsageRow } from './adopted.mjs'
import { applySessionLogs, preferScheduled } from '../areview/sessionLogRows.mjs'
import { readSessionLogs } from '../areview/sessionLogsRead.mjs'

export const SOURCE_ID = 'usage'

// → { reading, from: 'log' | 'cache' | 'none' }. Runtimes without a reader are not covered.
const readSession = async (session, { roots, cacheDir, readAt }) => {
  const { runtime, sessionId } = session
  if (!hasReader(runtime)) return { reading: notCoveredReading(runtime, sessionId, 'NO_READER'), from: 'none' }
  const { reading, from } = await readCachedSession({ runtime, roots, cacheDir, sessionId, readAt })
  return { reading: reading ?? notCoveredReading(runtime, sessionId, 'NO_LOG'), from }
}

// Runs a bot recorded on an engine the readers can't price: "runtime not covered: <engine>".
const engineWarnings = (uncoveredEngines) => uncoveredEngines.map(({ engine, runs }) => ({
  code: 'RUNTIME_NOT_COVERED', engine, runs, ref: `engine:${engine}`, reason: `runtime not covered: ${engine} (${runs} run${runs === 1 ? '' : 's'})`,
}))

const receiptOf = ({ startedAt, itemsRead, quarantine, warnings = [] }) => ({
  sourceId: SOURCE_ID, status: quarantine.length ? 'partial' : 'ok', startedAt, finishedAt: new Date().toISOString(),
  itemsRead, itemsExpected: null, quarantined: quarantine, warnings, error: null,
})

const countFrom = (reads, from) => reads.filter((r) => r.from === from).length

// The session's own reported USD, so a session that is wholly one run reports that run's total.
// A partial report (a resumed session's last process only) is never a session total.
const completeReport = (reading) => reading.costSource === 'reported' && reading.reportedPartial !== true
const reportedOf = (sessions, reads) => Object.fromEntries(sessions.map((s, i) => [
  `${s.runtime}:${s.sessionId}`, completeReport(reads[i].reading) ? reads[i].reading.costUsd : null,
]))

// The session's priced total: its run-cost split when it has one, else its transcript, read only
// when the reading needs it.
const summaryOf = (session, reading, summaries, { projectsDir, cacheDir }) => {
  if (!needsPricing(reading)) return undefined
  return summaries.get(`${session.runtime}:${session.sessionId}`) ?? priceSession({ projectsDir, sessionId: session.sessionId, cacheDir })
}

// Each session's reading, priced when it has no complete cost-state; a priced reading is cached, and
// kept when its transcript is gone (cache.mjs settlePriced).
const finalReadings = (sessions, reads, runCost, dirs) => {
  const summaries = new Map(runCost.sessions.map((s) => [s.key, s.session]))
  return sessions.map((s, i) => {
    const raw = reads[i].reading
    return settlePriced({ cacheDir: dirs.cacheDir, raw, final: pricedReading(raw, summaryOf(s, raw, summaries, dirs)) })
  })
}

// adoptedSkills: the skills whose stamps are skipped (ADOPTED_SKILLS; since T37 every stamp skill).
export const readUsage = async ({ outputRoot, claudeProjectsRoot, codexSessionsRoot, cacheDir, readAt = new Date().toISOString(), adoptedSkills = ADOPTED_SKILLS }) => {
  const roots = { claude: claudeProjectsRoot, codex: codexSessionsRoot }
  const startedAt = new Date().toISOString()
  // Adopted skills write task metrics (SPEC D6): their stamps are neither priced nor read from a transcript.
  const all = readStamps(outputRoot)
  const { quarantine } = all
  const stamps = all.stamps.filter((s) => !isAdoptedStamp(s, adoptedSkills))
  const { sessions, unknownRuntimeRuns, uncoveredEngines } = groupSessions(stamps)
  // One session at a time, so two cache writes never race.
  const reads = await sessions.reduce(async (prior, session) => [...(await prior), await readSession(session, { roots, cacheDir, readAt })], Promise.resolve([]))
  const scheduled = readSessionLogs({ dataRoot: dirname(outputRoot) })
  const reported = preferScheduled(reportedOf(sessions, reads), scheduled.sessions)
  const runCost = readRunCost({ outputRoot, projectsDir: claudeProjectsRoot, sessions, reported, readAt, cacheDir })
  const readings = finalReadings(sessions, reads, runCost, { projectsDir: claudeProjectsRoot, cacheDir })
  const read = [...sessions.map((session, i) => buildSessionRow(session, readings[i], readAt)), ...runCost.rows]
  const withLogs = applySessionLogs({ rows: read, sessions: scheduled.sessions, readAt })
  const rows = withLogs.rows.filter((r) => !isAdoptedUsageRow(r, adoptedSkills))
  return {
    rows,
    quarantine,
    receipts: [receiptOf({ startedAt, itemsRead: stamps.length, quarantine, warnings: engineWarnings(uncoveredEngines) })],
    notes: {
      stamps: stamps.length, adoptedSkipped: all.stamps.length - stamps.length, sessions: sessions.length, unknownRuntimeRuns, uncoveredEngines,
      fromLog: countFrom(reads, 'log'), fromCache: countFrom(reads, 'cache'), noReading: countFrom(reads, 'none'),
      runCost: runCost.notes,
      priced: readings.filter((r) => r.status === 'priced').length,
      sessionLogs: { files: scheduled.files, joined: scheduled.sessions.length, ...withLogs.notes, unmatched: scheduled.unmatched },
    },
  }
}

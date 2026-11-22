// readUsage: session stamps under output/ + Grok bot receipts under qa-runs + each session's usage
// reading → one `session-usage` row per (runtime, session id), one `usage` receipt
// (SPEC-stage-2-receipts §4.1–4.2, §4.4), plus `run-cost` rows splitting the sessions of configured
// skills into their runs' steps (runCost.mjs, SPEC-verify-areview-cost §4.8). A Claude session with no
// cost-state, or one covering only its last process, reads its priced total instead (pricedSession.mjs,
// D1, every skill): from its run-cost split, else from its transcript (sessionPricing.mjs).
// I/O edge: stamps, logs and receipts are read-only; only the usage cache is written.
import { hasReader, readSession as readCachedSession } from './cache.mjs'
import { readRunCost } from './runCost.mjs'
import { readGrokSession, receiptStamps, unknownSessionFolders } from './grokReceipts.mjs'
import { needsPricing, pricedReading } from './pricedSession.mjs'
import { priceSession } from './sessionPricing.mjs'
import { buildSessionRow, groupSessions, notCoveredReading } from './sessionRows.mjs'
import { readStamps } from './stamps.mjs'
import { findUsageReceipts } from '../grok/usageReceipts.mjs'

export const SOURCE_ID = 'usage'

const NO_RECEIPTS = { receipts: [], quarantine: [], notes: { duplicates: 0 } }

// → { reading, from: 'log' | 'receipt' | 'cache' | 'none' }. Runtimes without a reader are not covered.
const readSession = async (session, { roots, cacheDir, readAt }) => {
  const { runtime, sessionId } = session
  if (runtime === 'grok') {
    const { reading, from } = readGrokSession(session, { cacheDir, readAt })
    return { reading: reading ?? notCoveredReading(runtime, sessionId, 'NO_READER'), from }
  }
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
const summaryOf = (session, reading, summaries, projectsDir) => {
  if (!needsPricing(reading)) return undefined
  return summaries.get(`${session.runtime}:${session.sessionId}`) ?? priceSession({ projectsDir, sessionId: session.sessionId })
}

// Each session's reading, priced when it has no complete cost-state.
const finalReadings = (sessions, reads, runCost, projectsDir) => {
  const summaries = new Map(runCost.sessions.map((s) => [s.key, s.session]))
  return sessions.map((s, i) => pricedReading(reads[i].reading, summaryOf(s, reads[i].reading, summaries, projectsDir)))
}

const grokReceiptsOf = (qaRunsRoot, extractRoot) => (qaRunsRoot ? findUsageReceipts({ root: qaRunsRoot, extractRoot }) : NO_RECEIPTS)

export const readUsage = async ({ outputRoot, claudeProjectsRoot, codexSessionsRoot, cacheDir, qaRunsRoot, extractRoot, readAt = new Date().toISOString() }) => {
  const roots = { claude: claudeProjectsRoot, codex: codexSessionsRoot }
  const startedAt = new Date().toISOString()
  const { stamps, quarantine: stampQuarantine } = readStamps(outputRoot)
  const grok = grokReceiptsOf(qaRunsRoot, extractRoot)
  const quarantine = [...stampQuarantine, ...grok.quarantine]
  const { sessions, unknownRuntimeRuns, uncoveredEngines } = groupSessions([...stamps, ...receiptStamps(grok.receipts)])
  // One session at a time, so two cache writes never race.
  const reads = await sessions.reduce(async (prior, session) => [...(await prior), await readSession(session, { roots, cacheDir, readAt })], Promise.resolve([]))
  const runCost = readRunCost({ outputRoot, projectsDir: claudeProjectsRoot, sessions, reported: reportedOf(sessions, reads), readAt })
  const readings = finalReadings(sessions, reads, runCost, claudeProjectsRoot)
  return {
    rows: [...sessions.map((session, i) => buildSessionRow(session, readings[i], readAt)), ...runCost.rows],
    quarantine,
    receipts: [receiptOf({ startedAt, itemsRead: stamps.length + grok.receipts.length, quarantine, warnings: engineWarnings(uncoveredEngines) })],
    notes: {
      stamps: stamps.length, sessions: sessions.length, unknownRuntimeRuns, uncoveredEngines,
      fromLog: countFrom(reads, 'log'), fromCache: countFrom(reads, 'cache'), noReading: countFrom(reads, 'none'),
      grokReceipts: grok.receipts.length, grokReceiptDuplicates: grok.notes.duplicates, fromReceipt: countFrom(reads, 'receipt'),
      unknownSessionReceipts: unknownSessionFolders(grok.receipts), runCost: runCost.notes,
      priced: readings.filter((r) => r.status === 'priced').length,
    },
  }
}

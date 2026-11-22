// readUsage: session stamps under output/ + Grok bot receipts under qa-runs + each session's usage
// reading → one `session-usage` row per (runtime, session id), one `usage` receipt
// (SPEC-stage-2-receipts §4.1–4.2, §4.4), plus `run-cost` rows splitting the sessions of configured
// skills into their runs' steps (runCost.mjs, SPEC-verify-areview-cost §4.8).
// I/O edge: stamps, logs and receipts are read-only; only the usage cache is written.
import { hasReader, readSession as readCachedSession } from './cache.mjs'
import { readRunCost } from './runCost.mjs'
import { readGrokSession, receiptStamps, unknownSessionFolders } from './grokReceipts.mjs'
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
const reportedOf = (sessions, reads) => Object.fromEntries(sessions.map((s, i) => [
  `${s.runtime}:${s.sessionId}`, reads[i].reading.costSource === 'reported' ? reads[i].reading.costUsd : null,
]))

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
  return {
    rows: [...sessions.map((session, i) => buildSessionRow(session, reads[i].reading, readAt)), ...runCost.rows],
    quarantine,
    receipts: [receiptOf({ startedAt, itemsRead: stamps.length + grok.receipts.length, quarantine, warnings: engineWarnings(uncoveredEngines) })],
    notes: {
      stamps: stamps.length, sessions: sessions.length, unknownRuntimeRuns, uncoveredEngines,
      fromLog: countFrom(reads, 'log'), fromCache: countFrom(reads, 'cache'), noReading: countFrom(reads, 'none'),
      grokReceipts: grok.receipts.length, grokReceiptDuplicates: grok.notes.duplicates, fromReceipt: countFrom(reads, 'receipt'),
      unknownSessionReceipts: unknownSessionFolders(grok.receipts), runCost: runCost.notes,
    },
  }
}

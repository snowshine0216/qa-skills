// readRunCost: run-cost rows for sessions stamped by a configured skill (SPEC-verify-areview-cost
// §4.1, §4.8). I/O edge, read-only: per run folder its cost_report.json, else its trace file; per
// Claude session its main and subagent transcripts (lib/run-trace/usage/sessionFiles.mjs). Lines
// are reduced at once to usage numbers, first timestamps and the run folders a subagent names; no
// message text is returned; active intervals (lib/run-trace/usage/activeIntervals.mjs: timestamps
// and lengths only) give each run and step its AI time. The split itself is the pure runCostCore. Transcripts are read capped and
// never through a symlink (lib/run-trace/usage/transcriptRead.mjs); a refused one is recorded by its
// code (TRANSCRIPT_SYMLINK, TRANSCRIPT_TOO_LARGE) instead of NO_TRANSCRIPT. The main transcript's
// usage and active intervals are cached per file under cacheDir, so an unchanged transcript is not parsed again.
import { join } from 'node:path'
import { LLM_RATE_AUTHORITY } from '../../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { parseActiveIntervals } from '../../../../../../lib/run-trace/usage/activeIntervals.mjs'
import { parseAssistantUsage } from '../../../../../../lib/run-trace/usage/assistantUsage.mjs'
import { locateSession, readLines } from '../../../../../../lib/run-trace/usage/sessionFiles.mjs'
import { readTranscriptActivity, transcriptSkipCode } from '../../../../../../lib/run-trace/usage/transcriptRead.mjs'
import { stepsFromTrace } from '../../../../../../lib/run-trace/usage/traceSteps.mjs'
import { readCandidate } from '../shared/files.mjs'
import { RUN_COST_CONFIG } from './runCostConfig.mjs'
import { buildRunCost } from './runCostCore.mjs'
import { firstTimestamp, namedRunDirs } from './runCostTranscript.mjs'
import { configuredRuns } from './runKeys.mjs'

const MAX_REPORT_BYTES = 4 * 1024 * 1024

// Missing, unreadable, oversized or malformed → null: the next source is tried.
const readText = (path, maxBytes) => {
  try {
    return readCandidate(path, maxBytes ? { maxBytes } : undefined).text
  } catch {
    return null
  }
}

const parseJson = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isReport = (r) => isPlainObject(r) && Array.isArray(r.steps) && r.steps.every(isPlainObject) && isPlainObject(r.totals)

// file: a path under the run folder (POSIX), or undefined when the skill writes none.
const readCostReport = (dir, file) => {
  if (!file) return null
  const report = parseJson(readText(join(dir, ...file.split('/')), MAX_REPORT_BYTES) ?? '')
  return isReport(report) ? report : null
}

const readTraceSteps = (dir, file) => {
  const text = file ? readText(join(dir, ...file.split('/'))) : null
  if (text === null) return null
  return stepsFromTrace(text.split('\n').map(parseJson).filter(Boolean))
}

const stepSourceOf = (outputRoot, runDir, cfg) => {
  const dir = join(outputRoot, ...runDir.split('/'))
  return { costReport: readCostReport(dir, cfg.costReportFile), traceSteps: readTraceSteps(dir, cfg.traceFile) }
}

const subagentOf = (located, runDirs) => {
  const lines = readLines(located.transcript)
  return {
    id: located.id, agentType: located.agentType, namedRuns: namedRunDirs(lines, runDirs), firstTs: firstTimestamp(lines),
    usage: parseAssistantUsage(lines), intervals: parseActiveIntervals(lines),
  }
}

const NO_TRANSCRIPT = Object.freeze({ transcriptFound: false, main: [], mainIntervals: [], subagents: [] })

// A transcript that cannot be read leaves the session unsplit rather than failing the usage source.
const transcriptOf = ({ runtime, sessionId }, { projectsDir, cacheDir }, runDirs) => {
  if (runtime !== 'claude') return NO_TRANSCRIPT
  try {
    const located = locateSession({ projectsDir, sessionId })
    if (!located) return NO_TRANSCRIPT
    const { usage, intervals } = readTranscriptActivity(located.mainLog, { cacheDir })
    return { transcriptFound: true, main: usage, mainIntervals: intervals, subagents: located.subagents.map((s) => subagentOf(s, runDirs)) }
  } catch (error) {
    const code = transcriptSkipCode(error)
    return code ? { ...NO_TRANSCRIPT, transcriptSkipReason: code } : NO_TRANSCRIPT
  }
}

// A refused transcript: its code on the session summary and in place of each run's NO_TRANSCRIPT.
const withSkipReason = ({ rows, session }, reason) => {
  if (!reason) return { rows, session }
  const withReason = { ...session, transcriptSkipReason: reason }
  const rowOf = (row) => ({ ...row, facts: { ...row.facts, session: withReason, ...(row.facts.reason === 'NO_TRANSCRIPT' ? { reason } : {}) } })
  return { rows: rows.map(rowOf), session: withReason }
}

const sessionKey = (session) => `${session.runtime}:${session.sessionId}`

const readSession = (session, runs, ctx) => {
  const runDirs = [...new Set(runs.map((r) => r.runDir))].sort()
  const byKey = new Map(runs.map((r) => [r.key, r]))
  const stepSources = Object.fromEntries([...byKey.values()].map((r) => [r.key, stepSourceOf(ctx.outputRoot, r.runDir, ctx.config[r.skill])]))
  const reportedUsd = ctx.reported[sessionKey(session)] ?? null
  const { transcriptSkipReason, ...transcript } = transcriptOf(session, ctx, runDirs)
  return withSkipReason(buildRunCost({
    runtime: session.runtime, sessionId: session.sessionId, runs, stepSources, ...transcript,
    config: ctx.config, rates: ctx.rates, now: ctx.now, readAt: ctx.readAt, reportedUsd,
  }), transcriptSkipReason)
}

// sessions: groupSessions output; reported: { 'runtime:sessionId': reported session USD }.
// → { rows, sessions: [{ key, rows, session }], notes: { sessions, rows, unreconciled: [key] } }
// cacheDir: the usage cache dir (optional); parsed main-transcript usage is cached under it.
export const readRunCost = ({ outputRoot, projectsDir, sessions, reported = {}, readAt, now = readAt, rates = LLM_RATE_AUTHORITY, config = RUN_COST_CONFIG, cacheDir }) => {
  const ctx = { outputRoot, projectsDir, reported, readAt, now, rates, config, cacheDir }
  const read = sessions
    .map((session) => ({ session, runs: configuredRuns(session.stamps, config) }))
    .filter(({ runs }) => runs.length > 0)
    .map(({ session, runs }) => ({ key: sessionKey(session), ...readSession(session, runs, ctx) }))
  return {
    rows: read.flatMap((s) => s.rows),
    sessions: read,
    notes: { sessions: read.length, rows: read.reduce((n, s) => n + s.rows.length, 0), unreconciled: read.filter((s) => !s.session.reconciled).map((s) => s.key) },
  }
}

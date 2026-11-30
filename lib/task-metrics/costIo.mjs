// costSession: the I/O boundary that prices one Claude Code session from its own transcripts, for a
// skill's end step (SPEC D3, D4). Read-only. Transcripts are located by session id under projectsDir
// (lib/run-trace/usage/sessionFiles.mjs; default env CLAUDE_PROJECTS_DIR or ~/.claude/projects), read
// capped and never through a symlink, reduced to usage entries (assistantUsage.mjs) and priced by the
// pure costSessionUsage. Each subagent carries its task text (its first user message) so the skill
// can match it to the output_file it was given. since/until (ISO-8601) keep only usage inside them.
import { parseAssistantUsage } from '../run-trace/usage/assistantUsage.mjs'
import { locateSession, projectsDirOf, readLines } from '../run-trace/usage/sessionFiles.mjs'
import { readTranscriptUsage, transcriptSkipCode } from '../run-trace/usage/transcriptRead.mjs'
import { LLM_RATE_AUTHORITY } from '../run-trace/metrics/rateAuthority.mjs'
import { costSessionUsage } from './cost.mjs'
import { joinEfforts, thinkingEffortOf } from './thinkingEffort.mjs'
import { subagentTaskOf } from './transcript.mjs'
import { sessionModelOf } from './sessionModel.mjs'

const NO_TRANSCRIPT = Object.freeze({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })

const boundOf = (value, name) => {
  if (value === undefined || value === null) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) throw new Error(`costSession: ${name} must be an ISO-8601 timestamp`)
  return ms
}

const inWindow = (from, to) => (entry) => {
  const t = Date.parse(entry.ts)
  return (from === null || t >= from) && (to === null || t <= to)
}

const subagentOf = (located) => {
  const lines = readLines(located.transcript)
  return { id: located.id, agentType: located.agentType, usage: parseAssistantUsage(lines), task: subagentTaskOf(lines), effort: thinkingEffortOf(lines) }
}

const windowed = ({ main, subagents }, from, to) => {
  if (from === null && to === null) return { main, subagents }
  const keep = inWindow(from, to)
  const kept = subagents.map((s) => ({ ...s, usage: s.usage.filter(keep) })).filter((s) => s.usage.length > 0)
  return { main: main.filter(keep), subagents: kept }
}

const readSession = (located, cacheDir) => ({
  main: readTranscriptUsage(located.mainLog, { cacheDir }),
  subagents: located.subagents.map(subagentOf),
})

// The whole session's effort (not windowed): main, then subagents, first-seen order.
const sessionEffort = (mainLines, subagents) => joinEfforts([thinkingEffortOf(mainLines), ...subagents.map((s) => s.effort)])

// → { transcriptFound: true, rateAsOf, thinkingEffort, sessionModel, ...costSessionUsage result } or { transcriptFound: false, reason }
// (NO_TRANSCRIPT, or a refused read's code: TRANSCRIPT_SYMLINK, TRANSCRIPT_TOO_LARGE, TRANSCRIPT_NOT_REGULAR).
export const costSession = ({ sessionId, since, until, projectsDir = projectsDirOf(process.env), rates = LLM_RATE_AUTHORITY, cacheDir } = {}) => {
  const from = boundOf(since, 'since')
  const to = boundOf(until, 'until')
  try {
    const located = locateSession({ projectsDir, sessionId })
    if (!located) return NO_TRANSCRIPT
    const session = readSession(located, cacheDir)
    const usage = windowed(session, from, to)
    const mainLines = readLines(located.mainLog)
    // sessionModel: the whole session's model, at the same scope as thinkingEffort, for a window with no usage.
    return {
      transcriptFound: true, rateAsOf: rates?.as_of ?? null, thinkingEffort: sessionEffort(mainLines, session.subagents),
      sessionModel: sessionModelOf(mainLines), ...costSessionUsage(usage, { rates }),
    }
  } catch (error) {
    const reason = transcriptSkipCode(error)
    if (reason) return { transcriptFound: false, reason }
    if (error?.code === 'ENOENT') return NO_TRANSCRIPT
    throw error
  }
}

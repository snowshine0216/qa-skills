// A Claude session's priced total over all its usage lines, main and subagents (D1, owner 2026-11-22:
// every skill). I/O edge, read-only, for sessions readRunCost did not split. Lines are reduced at once
// to usage numbers (lib/run-trace/usage/assistantUsage.mjs) and priced by the shared rate table
// (usageCost.mjs); no message text is returned. Same shape as readRunCost's session summary, so
// pricedSession.mjs reads both alike. Transcripts are read capped and never through a symlink, their
// parsed usage cached per file under cacheDir (lib/run-trace/usage/transcriptRead.mjs).
import { LLM_RATE_AUTHORITY } from '../../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { parseAssistantUsage } from '../../../../../../lib/run-trace/usage/assistantUsage.mjs'
import { locateSession } from '../../../../../../lib/run-trace/usage/sessionFiles.mjs'
import { readTranscriptUsage, transcriptSkipCode } from '../../../../../../lib/run-trace/usage/transcriptRead.mjs'
import { costRow } from '../../../../../../lib/run-trace/usage/usageCost.mjs'

const refused = (transcriptSkipReason) => ({ transcriptFound: false, transcriptSkipReason, pricedTotal: { tokens: null, usd: null }, rateAsOf: null })

// → { transcriptFound: true, pricedTotal: { tokens, usd }, rateAsOf }, a refused transcript
// ({ transcriptFound: false, transcriptSkipReason }), or null (no transcript, unreadable).
export const priceSession = ({ projectsDir, sessionId, rates = LLM_RATE_AUTHORITY, cacheDir }) => {
  try {
    const located = locateSession({ projectsDir, sessionId })
    if (!located) return null
    const paths = [located.mainLog, ...located.subagents.map((s) => s.transcript)]
    const usage = paths.flatMap((path) => readTranscriptUsage(path, { cacheDir, parse: parseAssistantUsage }))
    const { tokens, usd } = costRow(usage, rates)
    return { transcriptFound: true, pricedTotal: { tokens, usd }, rateAsOf: rates?.as_of ?? null }
  } catch (error) {
    const code = transcriptSkipCode(error)
    return code ? refused(code) : null
  }
}

// A Claude session's priced total over all its usage lines, main and subagents (D1, owner 2026-11-22:
// every skill). I/O edge, read-only, for sessions readRunCost did not split. Lines are reduced at once
// to usage numbers (lib/run-trace/usage/assistantUsage.mjs) and priced by the shared rate table
// (usageCost.mjs); no message text is returned. Same shape as readRunCost's session summary, so
// pricedSession.mjs reads both alike.
import { LLM_RATE_AUTHORITY } from '../../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { parseAssistantUsage } from '../../../../../../lib/run-trace/usage/assistantUsage.mjs'
import { locateSession, readLines } from '../../../../../../lib/run-trace/usage/sessionFiles.mjs'
import { costRow } from '../../../../../../lib/run-trace/usage/usageCost.mjs'

// → { transcriptFound: true, pricedTotal: { tokens, usd }, rateAsOf } or null (no transcript, unreadable).
export const priceSession = ({ projectsDir, sessionId, rates = LLM_RATE_AUTHORITY }) => {
  try {
    const located = locateSession({ projectsDir, sessionId })
    if (!located) return null
    const usage = [located.mainLog, ...located.subagents.map((s) => s.transcript)].flatMap((path) => parseAssistantUsage(readLines(path)))
    const { tokens, usd } = costRow(usage, rates)
    return { transcriptFound: true, pricedTotal: { tokens, usd }, rateAsOf: rates?.as_of ?? null }
  } catch {
    return null
  }
}

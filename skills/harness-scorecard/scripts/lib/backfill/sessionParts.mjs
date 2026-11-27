// One session's parts from a run-cost row's facts.session, for the backfill chooser (design-backfill.md T34).
// Pure. Built on metrics/sessionParts.mjs (which also reads summaries written before the per-run lists):
// a not-recorded part of one run is that run's byRun share (a measured 0 stays 0); a shared overlap group,
// or an old not-recorded part spanning several runs, is a group. Tokens are the sum of the four counts.
import { notRecordedPartsOf, sharedPartsOf } from '../metrics/sessionParts.mjs'

const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']

export const finiteOrNull = (value) => (Number.isFinite(value) ? value : null)

/** Token object → input + output + cacheRead + cacheCreation, or null when any count is missing. */
export const tokenSum = (tokens) =>
  (tokens && TOKEN_KEYS.every((k) => Number.isFinite(tokens[k])) ? TOKEN_KEYS.reduce((a, k) => a + tokens[k], 0) : null)

const groupOf = (part) => ({ id: part.id, runs: part.runs, usd: finiteOrNull(part.usd), tokens: tokenSum(part.tokens) })

/** facts.session → { byRun: Map runDir → { usd, tokens }, groups: [{ id, runs, usd, tokens }], rest, priced, reconciled, transcriptFound }. */
export const sessionPartsOf = (summary) => {
  const notRecorded = notRecordedPartsOf(summary)
  const single = notRecorded.filter((p) => p.runs.length === 1)
  return {
    byRun: new Map(single.map((p) => [p.runs[0], { usd: finiteOrNull(p.usd), tokens: tokenSum(p.tokens) }])),
    groups: [...sharedPartsOf(summary), ...notRecorded.filter((p) => p.runs.length > 1)].map(groupOf),
    rest: finiteOrNull(summary?.restOfSession?.usd),
    priced: finiteOrNull(summary?.pricedTotal?.usd),
    reconciled: summary?.reconciled !== false,
    transcriptFound: summary?.transcriptFound === true,
  }
}

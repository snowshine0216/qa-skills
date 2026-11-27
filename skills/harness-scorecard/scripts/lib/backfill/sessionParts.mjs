// One session's parts from a run-cost row's facts.session, for the backfill chooser (design-backfill.md T34)
// and the reconciliation's split (sessionSplit.mjs). Pure.
// The parts of one session a function may pay (SPEC-verify-areview-cost §4.8): each part is { id, runs, tokens,
// usd, aiMs }: one per shared overlap group (shared.groups) and one per not-recorded run (notRecorded.byRun). A
// summary written before those lists existed reads its whole shared part, and its whole not-recorded part, as one
// part each, so old ledger rows split exactly as they did.
const legacyPart = (part) => (part?.runs?.length
  ? [{ id: part.runs.join(' + '), runs: part.runs, tokens: part.tokens ?? null, usd: part.usd ?? null, aiMs: part.aiMs ?? null }] : [])

export const sharedPartsOf = (summary) => summary?.shared?.groups ?? legacyPart(summary?.shared)
export const notRecordedPartsOf = (summary) => summary?.notRecorded?.byRun ?? legacyPart(summary?.notRecorded)

// Who a part belongs to for one function: 'mine' when every run in it is the function's; 'listed'
// when it touches the function's runs, or only runs no function owns (never dropped); else 'other'
// (another function's to pay or list). skillOf: run key → skill; own / owned: run-skill sets.
export const partClass = (part, { skillOf, own, owned }) => {
  const skills = part.runs.map((k) => skillOf.get(k))
  if (skills.every((s) => own.has(s))) return 'mine'
  if (skills.some((s) => own.has(s)) || skills.every((s) => !owned.has(s))) return 'listed'
  return 'other'
}

// For the chooser: a not-recorded part of one run is that run's byRun share (a measured 0 stays 0); a shared
// overlap group, or an old not-recorded part spanning several runs, is a group. Tokens are the sum of the four counts.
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

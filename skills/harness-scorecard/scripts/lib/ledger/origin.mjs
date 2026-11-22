// Which pipeline produced a row (SPEC-scorecard-areview §1, §3). Pure. automation-review pipeline-tc
// rows carry facts.origin 'areview'; originOf never defaults a row to an origin.
//
// The Grok bots are retired (SPEC-verify-areview-cost D3, D6): their rows stay in ledger.sqlite but no
// number reads them. isGrokRow is applied once, where the ledger is read (store.latestRows).
export const AREVIEW_ORIGIN = 'areview'
const GROK_ORIGIN = 'grok'
const GROK_BOT_SKILL = /^grok-[a-z]+-bot$/

export const originOf = (row) => row?.facts?.origin ?? null

export const isOrigin = (origin) => (row) => originOf(row) === origin

// Rows from before automation-review carried no origin: a pipeline-tc row without one is Grok's.
const grokTc = (row) => row.lane === 'pipeline-tc' && (originOf(row) === null || originOf(row) === GROK_ORIGIN)
const grokSession = (row) => {
  const runs = row.lane === 'session-usage' && Array.isArray(row.facts?.runs) ? row.facts.runs : []
  return runs.length > 0 && runs.every((r) => GROK_BOT_SKILL.test(r?.skill ?? ''))
}

export const isGrokRow = (row) => {
  if (String(row?.source?.kind ?? '').startsWith('grok-')) return true
  if (grokTc(row)) return true
  if (row.lane === 'fix') return originOf(row) === GROK_ORIGIN
  if (row.lane === 'clearance') return row.facts?.callOrigin === GROK_ORIGIN
  return grokSession(row)
}

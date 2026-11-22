// Per-session reconciliation of run-cost rows (SPEC-verify-areview-cost §3 rule 3, §4.8). Pure.
// Σ run totals (runs with step records) + the shared usage once + the usage of runs with no step
// records + rest of session = the priced session total from the same usage entries. A run whose
// total is the session's reported figure is counted at its priced figure (pricedUsd), so both sides
// come from the same entries and the same rate table. Tokens must match exactly; USD to 1e-9.
// Unknown stays unknown: any null USD part makes the USD check null, never 0.
import { addTokens, zeroTokens } from '../../../../../../lib/run-trace/usage/usageCost.mjs'

const USD_EPSILON = 1e-9
const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']

const pricedUsdOf = (totals) => (totals.usdSource === 'reported' ? totals.pricedUsd ?? null : totals.usd ?? null)

const sumUsd = (values) => (values.some((v) => v === null || v === undefined) ? null : values.reduce((a, b) => a + b, 0))
const sumTokens = (list) => (list.some((t) => !t) ? null : list.reduce((a, b) => addTokens(a, b), zeroTokens()))
const sameTokens = (a, b) => Boolean(a && b) && TOKEN_KEYS.every((k) => a[k] === b[k])

const usdCheck = (sum, total) => (sum === null || total === null ? null : Math.abs(sum - total) < USD_EPSILON)

// out: { rows, session } from buildRunCost.
export const reconcileRunCost = ({ rows, session }) => {
  const recorded = rows.map((r) => r.facts.totals).filter(Boolean)
  const parts = [session.shared, session.notRecorded, session.restOfSession]
  const runsUsd = sumUsd(recorded.map(pricedUsdOf))
  const usdSum = sumUsd([runsUsd, ...parts.map((p) => p.usd)])
  const tokenSum = sumTokens([...recorded.map((t) => t.tokens), ...parts.map((p) => p.tokens)])
  const usdOk = usdCheck(usdSum, session.pricedTotal.usd)
  const tokensOk = sameTokens(tokenSum, session.pricedTotal.tokens)
  return {
    ok: tokensOk && usdOk !== false,
    usd: {
      runs: runsUsd, shared: session.shared.usd, notRecorded: session.notRecorded.usd, rest: session.restOfSession.usd,
      sum: usdSum, total: session.pricedTotal.usd, ok: usdOk,
    },
    tokens: { sum: tokenSum, total: session.pricedTotal.tokens, ok: tokensOk },
  }
}

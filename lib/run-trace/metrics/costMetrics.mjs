// LLM USD metrics — PURE.
//
// A dollar figure is only summed over calls that have both measured tokens and a
// matching rate row. Missing tokens and unknown models stay holes: they never
// become $0.00. The four statuses stay distinct on purpose:
//
//   none         no calls — measured(0), not a guess about hidden work
//   unavailable  calls exist, none can be costed — unmeasurable, never 0
//   exact        every call measured, rated, and exact/reported
//   estimated    every call can be costed, at least one token_source is estimated
//   partial      some calls costed, others unmeasured or unmatched — a labeled floor
import { measured, unmeasurable } from '../schema.mjs'
import { costUsdForCall } from './rateAuthority.mjs'

const NONE_REASON = 'no llm calls recorded'
const UNAVAILABLE = (count) => `${count} llm call(s) recorded and none had both measured tokens and a matching rate`
const PARTIAL = (costed, total) => `${costed} of ${total} llm call(s) costed; the USD figure is a floor`
const ESTIMATED_REASON = 'at least one contributing token_source is estimated'

function callList(calls) {
  return Array.isArray(calls) ? calls : []
}

function pricedCalls(calls) {
  return calls.map((call) => costUsdForCall(call))
}

function sumUsd(rows) {
  return rows.reduce((total, row) => total + row.usd, 0)
}

function projectRunCost(calls) {
  const list = callList(calls)
  if (list.length === 0) {
    return { usd: measured(0), status: measured('none'), reason: measured(NONE_REASON) }
  }
  const priced = pricedCalls(list)
  const costed = priced.filter((row) => Number.isFinite(row.usd))
  if (costed.length === 0) {
    const reason = UNAVAILABLE(list.length)
    return { usd: unmeasurable(reason), status: measured('unavailable'), reason: measured(reason) }
  }
  const usd = measured(sumUsd(costed))
  if (costed.length < list.length) {
    const reason = PARTIAL(costed.length, list.length)
    return { usd, status: measured('partial'), reason: measured(reason) }
  }
  const allExact = priced.every((row) => row.status === 'exact')
  if (allExact) return { usd, status: measured('exact'), reason: measured(null) }
  return { usd, status: measured('estimated'), reason: measured(ESTIMATED_REASON) }
}

export const COST_METRICS = Object.freeze([
  {
    id: 'llm_cost_usd',
    describe: 'USD summed only over calls with measured tokens and a matching rate — never coerced unknown to zero',
    extract: ({ calls }) => projectRunCost(calls).usd,
  },
  {
    id: 'llm_cost_status',
    describe: 'exact | estimated | partial | unavailable | none — the honesty label that must travel with llm_cost_usd',
    extract: ({ calls }) => projectRunCost(calls).status,
  },
  {
    id: 'llm_cost_reason',
    describe: 'why the USD figure is a floor, unavailable, or absent — null when the total is exact',
    extract: ({ calls }) => projectRunCost(calls).reason,
  },
])

// One record step priced from usage entries (the shape of ownCost stepOf), shared by the record builders. PURE.
// Priced with costRow and the shared rate table, the same helper ownCost.mjs and cost.mjs use.
import { costRow } from '../run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../run-trace/metrics/rateAuthority.mjs'

const tokenTotal = (t) => t.input + t.output + t.cacheRead + t.cacheCreation
const seconds = (ms) => Math.round(ms / 1000)

// Active seconds over interval lists; unknown (null) when any list is unknown.
const activeSeconds = (lists) => (lists.some((l) => l === null)
  ? null : seconds(lists.flat().reduce((sum, i) => sum + i.ms, 0)))

/** → { name, group, llm_cost_usd, tokens, ai_seconds, wall_seconds, machine_seconds }; activeLists: interval lists (null = unknown). */
export const usageStepOf = ({ name, group, entries, activeLists, wallSeconds = null, rates = LLM_RATE_AUTHORITY }) => {
  const { tokens, usd } = costRow(entries, rates)
  return {
    name, group, llm_cost_usd: usd, tokens: tokenTotal(tokens),
    ai_seconds: activeSeconds(activeLists), wall_seconds: wallSeconds, machine_seconds: null,
  }
}

// costSessionUsage: one session's LLM cost, split into the main thread and each subagent (SPEC D3
// "Costing helper"). Pure. Usage entries are lib/run-trace/usage/assistantUsage.mjs records, priced
// by usageCost.mjs with the shared rate table (lib/run-trace/metrics/rateAuthority.mjs). Unknown is
// never 0: a part with an unpriced model has usd null and the model is listed in `unpriced`.
// The session total is costRow over every entry (main first, then subagents in order), so it equals
// the scorecard's priced session total (sessionPricing.mjs) to the bit.
import { LLM_RATE_AUTHORITY } from '../run-trace/metrics/rateAuthority.mjs'
import { costRow } from '../run-trace/usage/usageCost.mjs'

const timeOf = (entry) => Date.parse(entry.ts)

const edgeTs = (entries, pick) => {
  const timed = entries.filter((e) => Number.isFinite(timeOf(e)))
  if (timed.length === 0) return null
  return timed.reduce((best, e) => (pick(timeOf(e), timeOf(best)) ? e : best)).ts
}

// → { usd, tokens, models, firstAt, lastAt }; models: { [model]: { tokens, usd } }.
const partOf = (entries, rates) => {
  const { tokens, byModel, usd } = costRow(entries, rates)
  return { usd, tokens, models: byModel, firstAt: edgeTs(entries, (a, b) => a < b), lastAt: edgeTs(entries, (a, b) => a > b) }
}

const subagentPart = (subagent, rates) => ({
  ...partOf(subagent.usage ?? [], rates),
  agentType: subagent.agentType ?? null,
  file: `agent-${subagent.id}.jsonl`,
  ...(typeof subagent.task === 'string' ? { task: subagent.task } : {}),
})

const unpricedOf = (models) => Object.keys(models).filter((m) => models[m].usd === null).sort()

const normalized = (usage) => (Array.isArray(usage) ? { main: usage, subagents: [] } : { main: usage?.main ?? [], subagents: usage?.subagents ?? [] })

// usage: main-thread entries, or { main, subagents: [{ id, agentType?, usage, task? }] }.
// → { usd, tokens, models, main, bySubagent: { [id]: { usd, tokens, models, firstAt, lastAt, agentType, file, task? } }, unpriced }
export const costSessionUsage = (usage, { rates = LLM_RATE_AUTHORITY } = {}) => {
  const { main, subagents } = normalized(usage)
  const all = [...main, ...subagents.flatMap((s) => s.usage ?? [])]
  const { tokens, byModel, usd } = costRow(all, rates)
  return {
    usd, tokens, models: byModel,
    main: partOf(main, rates),
    bySubagent: Object.fromEntries(subagents.map((s) => [s.id, subagentPart(s, rates)])),
    unpriced: unpricedOf(byModel),
  }
}

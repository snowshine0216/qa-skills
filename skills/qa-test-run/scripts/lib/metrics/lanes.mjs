// qa-test-run lane subagents → record steps (SPEC-plan-run-metrics M3). PURE.
// A lane signs in with account QA_LANE_<n> (env QA_LANE_<n>_USER); its prompt names that account.
// Each lane number is one `lane-<n>` step (group lane), several subagents of one lane merged; subagents
// naming no lane, or two different lanes, go to one `subagents` step (group subagent). Priced with
// costRow and the shared rate table, the same helper lib/task-metrics ownCost.mjs and cost.mjs use.
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'

export const SUBAGENTS_STEP = 'subagents'
const LANE = /\bQA_LANE_(\d+)(?:_USER)?\b/g

/** Lane prompt → its lane number; null when none, or when two different lanes are named. */
export const laneOf = (taskText) => {
  const lanes = new Set([...String(taskText ?? '').matchAll(LANE)].map((m) => Number(m[1])))
  return lanes.size === 1 ? [...lanes][0] : null
}

const tokenTotal = (t) => t.input + t.output + t.cacheRead + t.cacheCreation
const seconds = (ms) => Math.round(ms / 1000)

// Active seconds over interval lists; unknown (null) when any list is unknown.
const activeSeconds = (lists) => (lists.some((l) => l === null)
  ? null : seconds(lists.flat().reduce((sum, i) => sum + i.ms, 0)))

/** One record step priced from usage entries; activeLists: interval lists (null = unknown). Shape of ownCost stepOf. */
export const usageStepOf = ({ name, group, entries, activeLists, wallSeconds = null, rates = LLM_RATE_AUTHORITY }) => {
  const { tokens, usd } = costRow(entries, rates)
  return {
    name, group, llm_cost_usd: usd, tokens: tokenTotal(tokens),
    ai_seconds: activeSeconds(activeLists), wall_seconds: wallSeconds, machine_seconds: null,
  }
}

const mergedStep = (name, group, subagents, rates) => usageStepOf({
  name, group, rates, entries: subagents.flatMap((s) => s.usage ?? []), activeLists: subagents.map((s) => s.active ?? null),
})

/** subagents: [{ task, usage: entries, active: intervals | null }] → lane-<n> steps in lane order, then subagents. */
export const laneStepsOf = ({ subagents, rates = LLM_RATE_AUTHORITY }) => {
  const tagged = subagents.map((s) => ({ lane: laneOf(s.task), subagent: s }))
  const lanes = [...new Set(tagged.map((t) => t.lane).filter((n) => n !== null))].sort((a, b) => a - b)
  const laneSteps = lanes.map((n) => mergedStep(`lane-${n}`, 'lane', tagged.filter((t) => t.lane === n).map((t) => t.subagent), rates))
  const rest = tagged.filter((t) => t.lane === null).map((t) => t.subagent)
  return rest.length ? [...laneSteps, mergedStep(SUBAGENTS_STEP, 'subagent', rest, rates)] : laneSteps
}

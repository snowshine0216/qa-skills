// qa-test-run lane subagents → record steps (SPEC-plan-run-metrics M3). PURE.
// A lane signs in with account QA_LANE_<n> (env QA_LANE_<n>_USER); its prompt names that account.
// Each lane number is one `lane-<n>` step (group lane), several subagents of one lane merged; subagents
// naming no lane, or two different lanes, go to one `subagents` step (group subagent). Priced by
// lib/task-metrics usageStepOf (costRow and the shared rate table).
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { usageStepOf } from '../../../../../lib/task-metrics/usageStep.mjs'

export const SUBAGENTS_STEP = 'subagents'
const LANE = /\bQA_LANE_(\d+)(?:_USER)?\b/g

/** Lane prompt → its lane number; null when none, or when two different lanes are named. */
export const laneOf = (taskText) => {
  const lanes = new Set([...String(taskText ?? '').matchAll(LANE)].map((m) => Number(m[1])))
  return lanes.size === 1 ? [...lanes][0] : null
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

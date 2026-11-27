// The totals of one Cost-by-feature round, and the field-by-field sum of several (SPEC-plan-run-metrics M5). Pure.
// Unknown stays null (sumOrNull, costStepsSession.mjs): a null in any sum makes the sum null, never 0. So an
// unavailable round (costUsd null) makes the feature USD null, and a record with no steps (steps null) has null
// step-derived USD, tokens, AI time and machine time.
// The one exception is machine time: a step that never runs a machine (an agent or gate step) reports
// machine_seconds null, so machine seconds sum only the steps that report a number. With steps present and
// none of them a machine step, machine time is 0. USD, tokens and AI time follow the strict rule.
// USD by skill: a round's cost lands in its skill's column (planUsd, runUsd, exploreUsd, authorUsd); the other columns are 0.
// The key order is the round order inside a feature (featureRounds.mjs): plan, then the scripted run, then the
// qa-test-explore runs that follow it (X7b), then the automation authored last. Explore's Bombadil step is group
// `machine`, never `pbt`, so it adds to machineSeconds and never to the plan-time pbtUsd / pbtMachineSeconds.
// Gate clock by task type, the same way: a plan_round's gateWallSeconds is its planGateSeconds and a test_run's its
// runGateSeconds; other rounds put 0 there. So a test run with no gate clock (null) blanks runGateSeconds only, not
// the plan gate total. A round keeps its own gateWallSeconds; the feature totals carry only the two split sums.
// unstampedActivity is a count of problems, so it sums non-null values only: null means the record predates the field.
import { sumOrNull } from './costStepsSession.mjs'

const SKILL_COLUMNS = Object.freeze({ 'qa-test-plan': 'planUsd', 'qa-test-run': 'runUsd', 'qa-test-explore': 'exploreUsd', 'qa-wdio-author': 'authorUsd' })
export const ROUND_SKILLS = Object.freeze(Object.keys(SKILL_COLUMNS))

export const TOTAL_KEYS = Object.freeze([
  'usd', 'planUsd', 'runUsd', 'exploreUsd', 'authorUsd', 'tlaUsd', 'pbtUsd', 'tokens', 'aiSeconds',
  'machineSeconds', 'tlaMachineSeconds', 'pbtMachineSeconds', 'ownerMinutes', 'planGateSeconds', 'runGateSeconds', 'elapsedSeconds', 'unstampedActivity',
])

const inGroup = (steps, group) => (group ? steps.filter((s) => s.group === group) : steps)
const strictSum = (steps, key, group) => (steps === null ? null : sumOrNull(inGroup(steps, group).map((s) => s[key])))
const machineSum = (steps, group) => (steps === null ? null : inGroup(steps, group).reduce((sum, s) => sum + (s.machine_seconds ?? 0), 0))

const GATE_COLUMNS = Object.freeze({ plan_round: 'planGateSeconds', test_run: 'runGateSeconds' })
const gateColumns = (taskType, seconds) => Object.fromEntries(Object.entries(GATE_COLUMNS).map(([t, column]) => [column, t === taskType ? seconds : 0]))
const skillColumns = (skill, usd) => Object.fromEntries(Object.entries(SKILL_COLUMNS).map(([s, column]) => [column, s === skill ? usd : 0]))

export const roundTotals = (facts) => {
  const steps = Array.isArray(facts.steps) ? facts.steps : null
  const usd = facts.costUsd ?? null
  return {
    usd, ...skillColumns(facts.skill, usd),
    tlaUsd: strictSum(steps, 'llm_cost_usd', 'tla'), pbtUsd: strictSum(steps, 'llm_cost_usd', 'pbt'),
    tokens: strictSum(steps, 'tokens'), aiSeconds: strictSum(steps, 'ai_seconds'),
    machineSeconds: machineSum(steps), tlaMachineSeconds: machineSum(steps, 'tla'), pbtMachineSeconds: machineSum(steps, 'pbt'),
    ownerMinutes: facts.humanMinutes ?? null, gateWallSeconds: facts.gateWallSeconds ?? null, ...gateColumns(facts.taskType, facts.gateWallSeconds ?? null),
    elapsedSeconds: facts.elapsedSeconds ?? null, unstampedActivity: facts.context?.unstamped_activity ?? null,
  }
}

// Field-by-field sum of round totals; an empty list sums to 0 (n 0 tells the reader there is nothing).
const knownSum = (values) => values.reduce((sum, v) => sum + (v ?? 0), 0)
const sumOf = (key) => (key === 'unstampedActivity' ? knownSum : sumOrNull)
export const sumTotals = (list) => Object.fromEntries(TOTAL_KEYS.map((key) => [key, sumOf(key)(list.map((t) => t[key]))]))

// The lower bound beside the strict totals (owner decision T27a): for usd and each skill column, the USD of the
// rounds that are priced, with k priced of the n rounds that land in that column. totals keep their null rule;
// k < n means pricedUsd.sum is a lower bound, k = n means it equals the total, k = 0 means nothing is known.
const pricedOf = (rounds) => {
  const priced = rounds.filter((r) => r.usd !== null)
  return { sum: priced.reduce((sum, r) => sum + r.usd, 0), k: priced.length, n: rounds.length }
}
export const pricedUsd = (rounds) => ({
  usd: pricedOf(rounds),
  ...Object.fromEntries(Object.entries(SKILL_COLUMNS).map(([skill, column]) => [column, pricedOf(rounds.filter((r) => r.skill === skill))])),
})

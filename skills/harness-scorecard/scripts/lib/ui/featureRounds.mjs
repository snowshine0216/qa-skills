// New feature test → Cost by feature → round (SPEC-plan-run-metrics M5). Pure: ledger rows in, the view model out.
// Rows: task-metric rows of qa-test-plan, qa-test-run, qa-test-explore (X7b) and qa-wdio-author inside the page filter.
// Feature key: facts.jiraKey, else the first Jira key in context.folder, runId or the roundId prefix, so variant
// folders (BCIN-6386-formal, BCIN-1140-android) roll up under their key. No key → the "no feature" row (key null).
// The dims do not know a task-metric row's feature, so a page feature filter is applied here, by that key.
// Rounds inside a feature: plan rounds by folder then n, then test runs, explore runs and author runs, each by runId.
// Totals and the null rule: featureRoundTotals.mjs. k counts the rounds with a known USD, n all rounds.
// pricedUsd: the priced rounds' USD per column with its own k / n, the lower bound a partly priced total shows.
// Features sort by USD descending, null USD after the priced ones, the no-feature row last.
import { firstJiraKey, isJiraKey } from '../jiraKey.mjs'
import { NO_FEATURE } from '../metrics/dims.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { ROUND_SKILLS, pricedUsd, roundTotals, sumTotals } from './featureRoundTotals.mjs'

const PLAN_ROUND = /@plan-r(\d+)$/
const planRoundN = (roundId) => {
  const m = typeof roundId === 'string' ? roundId.match(PLAN_ROUND) : null
  return m ? Number(m[1]) : null
}
const roundPrefix = (roundId) => (typeof roundId === 'string' ? roundId.split('@')[0] : null)

export const featureKeyOf = (facts) => {
  if (isJiraKey(facts.jiraKey)) return facts.jiraKey
  return [facts.context?.folder, facts.runId, roundPrefix(facts.roundId)].map(firstJiraKey).find(Boolean) ?? null
}

const roundOf = (facts) => ({
  id: facts.roundId ?? null, skill: facts.skill, taskType: facts.taskType, harnessVersion: facts.harnessVersion ?? null,
  folder: facts.context?.folder ?? facts.runId ?? null, n: planRoundN(facts.roundId),
  verdict: facts.agentVerdict ?? null, decision: facts.decision ?? null, decisionReason: facts.context?.decision_reason ?? null,
  costSource: facts.costSource ?? null, usd: facts.costUsd ?? null, steps: facts.steps ?? null, attempts: facts.attempts ?? [],
  totals: roundTotals(facts), runId: facts.runId ?? null,
})

const cmp = (a, b) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1)
const roundOrder = (a, b) => ROUND_SKILLS.indexOf(a.skill) - ROUND_SKILLS.indexOf(b.skill)
  || (a.skill === 'qa-test-plan' ? cmp(a.folder, b.folder) || cmp(a.n, b.n) : cmp(a.runId, b.runId))

const pricedCount = (rounds) => rounds.filter((r) => r.usd !== null).length
const strip = ({ runId, ...round }) => round

const featureOf = (key, rounds) => {
  const sorted = [...rounds].sort(roundOrder)
  return {
    key, folders: [...new Set(sorted.map((r) => r.folder).filter(Boolean))].sort(),
    totals: sumTotals(sorted.map((r) => r.totals)), pricedUsd: pricedUsd(sorted), k: pricedCount(sorted), n: sorted.length, rounds: sorted.map(strip),
  }
}

const usdDesc = (a, b) => (a.totals.usd === null) - (b.totals.usd === null) || (b.totals.usd ?? 0) - (a.totals.usd ?? 0) || cmp(a.key, b.key)
const featureOrder = (a, b) => (a.key === null) - (b.key === null) || usdDesc(a, b)

const groupByKey = (rows) => rows.reduce((groups, row) => {
  const key = featureKeyOf(row.facts)
  return new Map(groups).set(key, [...(groups.get(key) ?? []), roundOf(row.facts)])
}, new Map())

const featureFilter = (feature) => (f) => !feature || f.key === (feature === NO_FEATURE ? null : feature)

const selected = (rows, filter) => rows.filter((r) => r.lane === 'task-metric' && ROUND_SKILLS.includes(r.facts?.skill)).filter(rowPredicate(filter))

export const featureRounds = (rows, options = {}) => {
  const { feature, ...filter } = options.filter ?? {}
  const features = [...groupByKey(selected(rows, filter))].map(([key, rounds]) => featureOf(key, rounds))
    .filter(featureFilter(feature)).sort(featureOrder)
  const all = features.flatMap((f) => f.rounds)
  return { features, all: { totals: sumTotals(all.map((r) => r.totals)), pricedUsd: pricedUsd(all), k: pricedCount(all), n: all.length } }
}

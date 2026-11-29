// New feature test → By feature: where each feature's plan, run and explore work stands, and its last
// activity day (SPEC docs/2026-11-29-nft-feature-stage). Pure: ledger rows → Map<featureKey, { stage, lastActivity }>.
// Display only: no metric reads it. A stage comes from the row a collect revises in place (the plan folder's
// plan row, the run folder's run row, the explore run folder's explore-run row), so a later stage replaces it.
import { NO_FEATURE, featuresOf } from '../metrics/dims.mjs'

const WORK_LANES = new Set(['plan-scenario', 'run-finding', 'explore-run', 'author-pr'])

const PLAN_STATES = Object.freeze({ approved: 'approved', active: 'in-progress', abandoned: 'abandoned' })
const RUN_STATES = Object.freeze({ finished: 'finished', running: 'in-progress', paused: 'in-progress' })
const EXPLORE_STATES = Object.freeze({ running: 'in-progress', 'awaiting-triage': 'in-progress', triaged: 'triaged' })

const isPlan = (r) => r.lane === 'plan-scenario' && r.facts?.kind === 'plan'
const isRun = (r) => r.lane === 'run-finding' && r.facts?.kind === 'run'
const isExplore = (r) => r.lane === 'explore-run'

// Newest first: the row day, then the folder or run name (run names start with their timestamp).
const newestFirst = (name) => (a, b) => b.date.localeCompare(a.date) || String(name(b)).localeCompare(String(name(a)))
const newest = (rows, name) => [...rows].sort(newestFirst(name))[0] ?? null

const planStage = (plans) => {
  const pick = newest(plans.filter((r) => r.facts.status === 'approved'), (r) => r.facts.folder) ?? newest(plans, (r) => r.facts.folder)
  if (!pick) return null
  const { status, statusRaw, folder } = pick.facts
  return { state: PLAN_STATES[status] ?? 'in-progress', label: statusRaw ?? status ?? 'unknown', folder }
}

const runStage = (runs) => {
  const pick = newest(runs, (r) => r.facts.run)
  if (!pick) return null
  const runState = pick.facts.runState ?? null
  return { state: runState ? RUN_STATES[runState] ?? 'unknown' : 'unknown', label: runState ?? 'unknown', run: pick.facts.run }
}

const exploreStage = (explores) => {
  const pick = newest(explores, (r) => r.facts.run)
  if (!pick) return null
  const { state, run } = pick.facts
  return { state: EXPLORE_STATES[state] ?? 'stopped', label: String(state ?? 'unknown').replaceAll('-', ' '), run }
}

const lastDay = (rows) => rows.reduce((day, r) => (r.date > day ? r.date : day), '') || null

const entryOf = (rows) => ({
  stage: { plan: planStage(rows.filter(isPlan)), run: runStage(rows.filter(isRun)), explore: exploreStage(rows.filter(isExplore)) },
  lastActivity: lastDay(rows),
})

// Each work row under every feature key it names; rows with no key are left out.
const byFeature = (rows) => rows.filter((r) => WORK_LANES.has(r.lane))
  .flatMap((r) => featuresOf(r).filter((key) => key !== NO_FEATURE).map((key) => [key, r]))
  .reduce((groups, [key, r]) => new Map(groups).set(key, [...(groups.get(key) ?? []), r]), new Map())

export const featureStages = (rows) => new Map([...byFeature(rows)].map(([key, list]) => [key, entryOf(list)]))

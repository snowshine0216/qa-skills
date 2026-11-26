// TLA+ and PBT machine time per plan round (SPEC-plan-run-metrics Assumptions 3–4) — PURE.
//
// A TLC run (formal-tlc-run/v1 run.json) counts in the round holding its startedAt, the coverage
// record (formal-coverage/v1) in the round holding its `at`, and a PBT run (formal-pbt-run/v1
// summary.json) in the round holding its startedAt only when its featureKey is this folder's key: a
// surface run (featureKey null) is never attributed. Seconds are round(wallMs / 1000), summed. A run
// with a missing or invalid wallMs, or outside every closed round, is skipped. A round where nothing
// ran gets zeros: we looked and there was none.
import { roundIndexAt } from './rounds.mjs'

const KEY_PREFIX = /^[A-Z][A-Z0-9]*-\d+/

/** 'BCIN-6386-formal' → 'BCIN-6386'; null when the folder has no Jira key prefix. */
export const featureKeyOf = (folder) => (typeof folder === 'string' ? KEY_PREFIX.exec(folder)?.[0] ?? null : null)

const ZERO = Object.freeze({ model_run_seconds: 0, coverage_seconds: 0, pbt_seconds: 0, pbt_runs: 0 })

const validWall = (wallMs) => typeof wallMs === 'number' && Number.isFinite(wallMs) && wallMs >= 0

// → [{ n, field, seconds }] for each run that lands in a closed round.
const hitsOf = (rounds, runs, tsOf, field) => runs
  .filter((run) => validWall(run?.wallMs) && typeof tsOf(run) === 'string')
  .map((run) => ({ n: roundIndexAt(rounds, tsOf(run)), field, seconds: Math.round(run.wallMs / 1000) }))
  .filter((hit) => hit.n !== null)

const addHit = (acc, { n, field, seconds }) => {
  const prev = acc[n]
  const runs = field === 'pbt_seconds' ? { pbt_runs: prev.pbt_runs + 1 } : {}
  return { ...acc, [n]: { ...prev, [field]: prev[field] + seconds, ...runs } }
}

/** → { [n]: { model_run_seconds, coverage_seconds, pbt_seconds, pbt_runs } } for every given round. */
export const machineByRound = ({ rounds, tlcRuns = [], coverage = null, pbtRuns = [], featureKey = null }) => {
  const ownPbt = featureKey === null ? [] : pbtRuns.filter((run) => run?.featureKey === featureKey)
  const hits = [
    ...hitsOf(rounds, tlcRuns, (run) => run.startedAt, 'model_run_seconds'),
    ...hitsOf(rounds, coverage ? [coverage] : [], (run) => run.at, 'coverage_seconds'),
    ...hitsOf(rounds, ownPbt, (run) => run.startedAt, 'pbt_seconds'),
  ]
  const empty = Object.fromEntries(rounds.map((r) => [r.n, { ...ZERO }]))
  return hits.reduce(addHit, empty)
}

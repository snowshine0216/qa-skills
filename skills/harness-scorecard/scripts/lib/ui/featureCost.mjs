// New feature test → by feature: cost per skill per feature (SPEC-unit-details §2.8). Pure.
// Sessions are the New feature test Spend's own members (metrics/totals.mjs membership: on or after
// RECEIPTS_SINCE, inside the filter, every stamped skill a New feature test skill). A session that
// paid for rows of two features shows its full cost in both, counted as shared (owner 2026-11-18);
// a session that ran two skills shows in both skill columns and once in the total. The All features
// row (key null) counts each member once, so its total equals the function's Spend. Reported or priced
// values only (D1): a session with neither lowers k, never adds 0.
import { featuresOf } from '../metrics/dims.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { FUNCTIONS, runSkillsOf } from '../metrics/functions.mjs'
import { hasSessionUsd } from '../metrics/sessionSpend.mjs'
import { membership, sessionsInSpan } from '../metrics/totals.mjs'

const NFT = FUNCTIONS.find((fn) => fn.id === 'new-feature-test')
export const COST_COLUMNS = Object.freeze(['qa-test-plan', 'qa-test-run', 'qa-wdio-author'])

const reported = (s) => hasSessionUsd(s.facts) // reported, or priced (D1, every skill)
const cents6 = (x) => Math.round(x * 1e6) / 1e6
const skillsOf = (s) => (s.facts.runs ?? []).map((r) => r.skill)
const paysForSeveral = (s) => (s.facts.attribution?.features ?? []).length > 1

const cell = (sessions, sharedCounts) => {
  const paid = sessions.filter(reported)
  return {
    usd: paid.length ? cents6(paid.reduce((sum, s) => sum + s.facts.costUsd, 0)) : null,
    k: paid.length, n: sessions.length, shared: sharedCounts ? sessions.filter(paysForSeveral).length : 0,
  }
}

// key: a feature key, or null for the All features row.
export const featureCost = (rows, key, options) => {
  const { members } = membership(sessionsInSpan(rows, rowPredicate(options.filter)), runSkillsOf(NFT))
  const sessions = key === null ? members : members.filter((s) => featuresOf(s).includes(key))
  const perFeature = key !== null
  return {
    skills: Object.fromEntries(COST_COLUMNS.map((skill) => [skill, cell(sessions.filter((s) => skillsOf(s).includes(skill)), perFeature)])),
    total: cell(sessions, perFeature),
  }
}

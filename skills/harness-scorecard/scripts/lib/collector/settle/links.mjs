// Settle: cross-source links. Pure.
// - author-pr rows get merged / firstCiGreen from their PR (joined by number, else by Jira key);
// - defects get the merged-PR evidence count and the workflow that claimed them, with its basis:
//   a pipeline TC join, a run join, a pipeline TC named in the ticket, else the Jira Regression
//   field (Yes = pipeline, Found by new feature testing = qa-test-run; owner 2026-11-17);
// - the qa-test-run run list, for the escape marks.
// Expected defects are not settled here: run.detection reads corrected defect rows in the metric
// (metrics/runDetection.mjs, SPEC-nft-authentic §4.4), since owner answers apply on read.
import { rowId } from '../../ledger/rowId.mjs'

const day = (iso) => (iso ? String(iso).slice(0, 10) : null)
const after = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000

// ── author PRs ─────────────────────────────────────────────────────────────────
const mergedOf = (pr) => (pr.mergedAt ? true : pr.state === 'CLOSED' ? false : null)

const prForRun = (row, prList) =>
  prList.filter((p) => p.repo === row.facts.repo && (p.keys ?? []).includes(row.facts.key) && after(row.date, day(p.createdAt)) >= 0)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null

// The reader stores the run's own PR as facts.prNumber (facts.pr is the 'repo#n' label).
const linkAuthor = (row, prs, prList) => {
  const own = row.facts.prNumber ? prs.get(`${row.facts.repo}#${row.facts.prNumber}`) ?? null : null
  const pr = own ?? prForRun(row, prList)
  if (!pr) return row
  const joined = own ? {} : { prJoinedBy: 'key' }
  return {
    ...row, id: rowId('author-pr', `${pr.repo}#${pr.number}`),
    facts: { ...row.facts, pr: pr.number, merged: mergedOf(pr), mergedAt: day(pr.mergedAt), firstCiGreen: pr.firstCiGreen ?? null, ...joined },
  }
}

const firstById = (rows) => [...rows.reduce((m, r) => (m.has(r.id) ? m : new Map(m).set(r.id, r)), new Map()).values()]

export const linkAuthorPrs = (rows, prs) => {
  const prList = [...prs.values()]
  const linked = rows.map((r) => (r.lane === 'author-pr' ? linkAuthor(r, prs, prList) : r))
  return firstById(linked)
}

// ── defects ────────────────────────────────────────────────────────────────────
const keySet = (rows, lane, keysOf) => new Set(rows.filter((r) => r.lane === lane).flatMap(keysOf))
const BASIS_WORKFLOW = Object.freeze({ 'pipeline-tc': 'pipeline', run: 'qa-test-run', 'ticket-tc': 'pipeline' })
const REGRESSION_WORKFLOW = Object.freeze({ yes: 'pipeline', 'new-feature': 'qa-test-run' })

export const linkDefects = (rows, evidence = {}) => {
  const pipeline = keySet(rows, 'pipeline-tc', (r) => r.facts.jiraKeys ?? [])
  const runs = keySet(rows, 'run-finding', (r) => (r.facts.jiraKey ? [r.facts.jiraKey] : []))
  const pipelineTcs = keySet(rows, 'pipeline-tc', (r) => (r.facts.tc ? [r.facts.tc] : []))
  const key = (r) => r.id.slice('defect:'.length)
  // The TC named in the ticket adds pipeline evidence after the existing joins (owner 2026-11-16).
  const namesPipelineTc = (r) => (r.facts.tcIds ?? []).some((tc) => pipelineTcs.has(tc))
  const basisOf = (r) => {
    if (pipeline.has(key(r))) return 'pipeline-tc'
    if (runs.has(key(r))) return 'run'
    if (namesPipelineTc(r)) return 'ticket-tc'
    return REGRESSION_WORKFLOW[r.facts.regression] ? 'regression-field' : null
  }
  const workflowOf = (r, basis) => (basis === 'regression-field' ? REGRESSION_WORKFLOW[r.facts.regression] : BASIS_WORKFLOW[basis] ?? 'other')
  return rows.map((r) => {
    if (r.lane !== 'defect') return r
    const basis = basisOf(r)
    return { ...r, facts: { ...r.facts, mergedPrs: evidence[key(r)] ?? r.facts.mergedPrs ?? 0, workflow: workflowOf(r, basis), workflowBasis: basis } }
  })
}

// ── qa-test-run runs ───────────────────────────────────────────────────────────
export const featureKeyOf = (feature) => feature.match(/^[A-Z][A-Z0-9]+-\d+/)?.[0] ?? null

export const runsFromFindings = (findings) => [...findings.reduce((m, r) => {
  const [, feature, run] = r.id.split(':')
  return m.has(`${feature}:${run}`) ? m : new Map(m).set(`${feature}:${run}`, { feature, run, date: r.date })
}, new Map()).values()]

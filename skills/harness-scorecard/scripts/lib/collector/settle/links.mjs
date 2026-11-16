// Settle: cross-source links. Pure.
// - author-pr rows get merged / firstCiGreen from their PR (joined by number, else by Jira key);
// - defects get the merged-PR evidence count and the workflow that claimed them;
// - each qa-test-run run gets its expected defects (catalog: run.detection).
import { rowId } from '../../ledger/rowId.mjs'
import { genuineness } from '../../metrics/genuineness.mjs'

const EXPECTED_WINDOW_DAYS = 30
const FOUND = ['real', 'duplicate']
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
    facts: { ...row.facts, pr: pr.number, merged: mergedOf(pr), firstCiGreen: pr.firstCiGreen ?? null, ...joined },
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

export const linkDefects = (rows, evidence = {}) => {
  const pipeline = keySet(rows, 'pipeline-tc', (r) => r.facts.jiraKeys ?? [])
  const runs = keySet(rows, 'run-finding', (r) => (r.facts.jiraKey ? [r.facts.jiraKey] : []))
  const key = (r) => r.id.slice('defect:'.length)
  const workflow = (r) => (pipeline.has(key(r)) ? 'pipeline' : runs.has(key(r)) ? 'qa-test-run' : 'other')
  return rows.map((r) => (r.lane !== 'defect' ? r : {
    ...r, facts: { ...r.facts, mergedPrs: evidence[key(r)] ?? r.facts.mergedPrs ?? 0, workflow: workflow(r) },
  }))
}

// ── expected defects per run ───────────────────────────────────────────────────
const featureKeyOf = (feature) => feature.match(/^[A-Z][A-Z0-9]+-\d+/)?.[0] ?? null

const runsFromFindings = (findings) => [...findings.reduce((m, r) => {
  const [, feature, run] = r.id.split(':')
  return m.has(`${feature}:${run}`) ? m : new Map(m).set(`${feature}:${run}`, { feature, run, date: r.date })
}, new Map()).values()]

const outcomeFor = (run, defectKey, findings, asOf) => {
  const mine = findings.filter((f) => f.id.startsWith(`run-finding:${run.feature}:${run.run}:`) && f.facts.jiraKey === defectKey)
  if (mine.some((f) => FOUND.includes(f.facts.verdict))) return 'found'
  if (mine.length) return 'misclassified'
  return after(run.date, asOf) >= EXPECTED_WINDOW_DAYS ? 'missed' : 'pending'
}

const expectedFor = (run, realDefects, findings, asOf) => {
  const feature = featureKeyOf(run.feature)
  const ownKeys = new Set(findings.filter((f) => f.id.startsWith(`run-finding:${run.feature}:${run.run}:`)).map((f) => f.facts.jiraKey).filter(Boolean))
  const expected = realDefects.filter((d) => ownKeys.has(d.id.slice(7)) || ((d.facts.links ?? []).includes(feature) && after(run.date, d.date) >= 0 && after(run.date, d.date) <= EXPECTED_WINDOW_DAYS))
  return expected.map((d) => ({
    id: rowId('run-finding', run.feature, run.run, 'expected', d.id.slice(7)), lane: 'run-finding', date: run.date,
    project: d.project, view: null, job: null, model: null,
    facts: { kind: 'expected-defect', jiraKey: d.id.slice(7), feature, outcome: outcomeFor(run, d.id.slice(7), findings, asOf) },
    source: d.source,
  }))
}

// runs: [{ feature, run, date }] from the run reader (includes runs with no findings);
// defaults to the runs seen in finding rows.
export const expectedDefects = (rows, asOf, runs = null) => {
  const findings = rows.filter((r) => r.lane === 'run-finding' && r.facts.kind === 'finding')
  const realDefects = rows.filter((r) => r.lane === 'defect' && genuineness(r) === 'real')
  return (runs ?? runsFromFindings(findings)).flatMap((run) => expectedFor(run, realDefects, findings, asOf))
}

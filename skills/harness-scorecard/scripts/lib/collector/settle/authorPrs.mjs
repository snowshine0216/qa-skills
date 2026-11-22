// Settle: qa-wdio-author PRs → features (SPEC-unit-details §2.5). Pure.
// A run joins a PR, in order: the PR it recorded (pr.json / task.pr_url, facts.prNumber); else, only
// when the run wrote tests (author stage completed), the earliest PR opened on or after the run whose
// changed files include the run's spec paths, else one naming the feature key, a TC id <KEY>_nn or the
// key in its branch name. An empty run repo no longer blocks a join. Runs are joined latest first and
// a PR is claimed once, so a PR another run recorded is never taken by a search.
// A feature's earliest PR naming its key (opened on or after the feature's first plan, run or author
// activity, changing a test file), when no run claimed that PR, is a no-run row (facts.noRun: owner
// 2026-11-18, "count such PRs"), even when a run of the feature joined a later PR (25313 before its
// record-pr backfill); later PRs naming the key are follow-up fixes and are not units.
// Last, each contract TC is marked covered by the merged PR of its feature that changed its spec file.
// A PR a fix row claimed (fixPrs.mjs runs first: prSource 'recorded' or 'github-match') is that fix's;
// neither search takes it, so one PR is never both a fix's and an author run's.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { normalizePr } from './fixDirect.mjs'

const day = (iso) => (iso ? String(iso).slice(0, 10) : null)
const after = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000
const prKey = (p) => `${p.repo}#${p.number}`
const mergedOf = (pr) => (pr.mergedAt ? true : pr.state === 'CLOSED' ? false : null)
const earliest = (prs) => [...prs].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0] ?? null
const escaped = (key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ── how a PR names a feature ───────────────────────────────────────────────────
const namesKey = (key) => (p) => (p.keys ?? []).includes(key)
const namesTc = (key) => (p) => (p.tcs ?? []).some((tc) => tc.startsWith(`${key}_`))
const branchNames = (key) => (p) => new RegExp(`(^|[^A-Za-z0-9])${escaped(key)}(?![0-9])`, 'i').test(p.headRefName ?? '')
const sharesSpec = (paths) => (p) => paths.some((s) => (p.files ?? []).includes(s))

const SEARCHES = Object.freeze([
  ['spec-files', (f) => sharesSpec(f.specPaths ?? [])],
  ['key', (f) => namesKey(f.key)],
  ['tc', (f) => namesTc(f.key)],
  ['branch', (f) => branchNames(f.key)],
])

// ── PRs fix rows claimed ───────────────────────────────────────────────────────
const FIX_PR_SOURCES = Object.freeze(['recorded', 'github-match'])
const fixClaims = (rows) => new Set(rows
  .filter((r) => r.lane === 'fix' && FIX_PR_SOURCES.includes(r.facts?.prSource))
  .flatMap((r) => [r.facts.pr, ...(r.facts.prs ?? [])].map(normalizePr).filter(Boolean)))

// ── runs ───────────────────────────────────────────────────────────────────────
const recordedPr = (row, prs) => (row.facts.prNumber ? prs.get(`${row.facts.repo}#${row.facts.prNumber}`) ?? null : null)

const searchedPr = (row, prList, claimed) => {
  if (row.facts.authorStage !== 'completed') return null
  const open = prList.filter((p) => !claimed.has(prKey(p)) && (!row.facts.repo || p.repo === row.facts.repo) && after(row.date, day(p.createdAt)) >= 0)
  return SEARCHES.reduce((found, [by, test]) => found ?? ((p) => (p ? { pr: p, by } : null))(earliest(open.filter(test(row.facts)))), null)
}

const prFacts = (pr, by) => ({ pr: pr.number, merged: mergedOf(pr), mergedAt: day(pr.mergedAt), firstCiGreen: pr.firstCiGreen ?? null, prJoinedBy: by })
const joinedRow = (row, pr, by) => ({ ...row, id: rowId('author-pr', prKey(pr)), facts: { ...row.facts, ...prFacts(pr, by) } })

const latestFirst = (a, b) => b.date.localeCompare(a.date) || String(b.facts.runId).localeCompare(String(a.facts.runId))

// → Map run row (by identity: two reader rows can share a PR id) → its linked row; recorded PRs and
// fix-claimed PRs are taken before any search runs. A run whose feature already has a PR from a later
// run never searches (it was superseded; a search would take a follow-up fix PR).
const linkRuns = (runs, prs, fixClaimed) => {
  const prList = [...prs.values()]
  const taken = new Set([...fixClaimed, ...runs.map((r) => recordedPr(r, prs)).filter(Boolean).map(prKey)])
  const step = ({ byId, claimed, fed }, row, linkedRow, pr) => ({
    byId: new Map(byId).set(row, linkedRow),
    claimed: pr ? new Set([...claimed, prKey(pr)]) : claimed,
    fed: linkedRow !== row || row.facts.prNumber ? new Set([...fed, row.facts.key]) : fed,
  })
  return [...runs].sort(latestFirst).reduce((state, row) => {
    const own = recordedPr(row, prs)
    if (own) return step(state, row, joinedRow(row, own, 'run'))
    // A PR the run recorded but the GitHub read lacks (older, or another repo) still stands.
    if (row.facts.prNumber || state.fed.has(row.facts.key)) return step(state, row, row)
    const found = searchedPr(row, prList, state.claimed)
    return found ? step(state, row, joinedRow(row, found.pr, found.by), found.pr) : step(state, row, row)
  }, { byId: new Map(), claimed: taken, fed: new Set() }).byId
}

// ── PRs with no run ────────────────────────────────────────────────────────────
// The day each feature's work started: its earliest plan, author run or qa-test-run run row.
const activityKey = (r) => {
  if (r.lane === 'author-pr' || (r.lane === 'plan-scenario' && r.facts?.kind === 'plan')) return r.facts?.key
  return r.lane === 'run-finding' && r.facts?.kind === 'run' ? r.facts.planKey : null
}
const featureStarts = (rows) => rows.reduce((m, r) => {
  const key = activityKey(r)
  return key && (!m.has(key) || r.date < m.get(key)) ? new Map(m).set(key, r.date) : m
}, new Map())
const featureKeysOf = (rows) => [...new Set(rows
  .filter((r) => r.lane === 'author-pr' || (r.lane === 'plan-scenario' && r.facts?.kind === 'plan'))
  .map((r) => r.facts?.key).filter(Boolean))].sort()
const keysWithRuns = (rows) => new Set(rows.filter((r) => r.lane === 'author-pr' && r.facts?.runId).map((r) => r.facts.key))
// An automation PR changes a test file; with its file list unread (null or empty), it is given the
// benefit of the doubt.
const touchesTests = (p) => !Array.isArray(p.files) || p.files.length === 0 || p.files.some((f) => /(^|\/)tests?\//.test(f))

const noRunRow = (key, pr, readAt, hasRuns) => ({
  id: rowId('author-pr', prKey(pr)), lane: 'author-pr', date: day(pr.createdAt), project: key.split('-')[0] || null, view: null, job: null, model: null,
  facts: {
    key, runId: null, repo: pr.repo, prNumber: pr.number, prStatus: null, runStatus: null, authorStage: null, specPaths: [],
    contractApproved: false, contract: [], noRun: true, featureHasRuns: hasRuns, ...prFacts(pr, 'feature-key'),
  },
  source: { kind: 'github-pr', ref: `pr:${prKey(pr)}`, hash: null, readAt },
})

// The feature's earliest PR naming its key, opened on or after the feature's first activity and
// changing a test file (code review 2026-11-18), when no run claimed it.
const noRunRows = (rows, prList, used, readAt) => {
  const starts = featureStarts(rows)
  const withRuns = keysWithRuns(rows)
  const candidates = (key) => prList.filter((p) => namesKey(key)(p) && day(p.createdAt) >= (starts.get(key) ?? '') && touchesTests(p))
  return featureKeysOf(rows).reduce(({ out, taken }, key) => {
    const first = earliest(candidates(key))
    if (!first || taken.has(prKey(first))) return { out, taken }
    return { out: [...out, noRunRow(key, first, readAt, withRuns.has(key))], taken: new Set([...taken, prKey(first)]) }
  }, { out: [], taken: used }).out
}

// ── contract coverage (SPEC-unit-details §2.6, owner 2026-11-18) ───────────────
// A contract TC is authored when a merged PR of its feature changed its spec file; the row's own PR
// is named first, then the feature's other merged PRs, earliest first.
const mergedPrsOf = (rows, prs, key) => rows.filter((r) => r.lane === 'author-pr' && r.facts.key === key && r.facts.merged === true)
  .map((r) => prs.get(r.id.slice(PREFIX.length))).filter(Boolean)
const coverer = (row, candidates, specPath) => {
  if (!specPath) return null
  const changed = candidates.filter((p) => (p.files ?? []).includes(specPath))
  const own = changed.find((p) => `author-pr:${prKey(p)}` === row.id)
  return own ?? earliest(changed)
}
// A merged PR whose changed files could not be read (files null) leaves an uncovered TC pending
// (covered null, unreadFiles), never a miss.
const coverageOf = (row, candidates, c) => {
  const p = coverer(row, candidates, c.specPath)
  if (p) return { ...c, covered: true, coveredBy: prKey(p) }
  const unread = c.specPath ? candidates.filter((x) => !Array.isArray(x.files)).map(prKey) : []
  return unread.length ? { ...c, covered: null, coveredBy: null, unreadFiles: unread } : { ...c, covered: false, coveredBy: null }
}
const withCoverage = (rows, prs) => rows.map((row) => {
  if (row.lane !== 'author-pr' || !(row.facts.contract ?? []).length) return row
  const candidates = mergedPrsOf(rows, prs, row.facts.key)
  return { ...row, facts: { ...row.facts, contract: row.facts.contract.map((c) => coverageOf(row, candidates, c)) } }
})

// A PR-keyed row id is 'author-pr:<repo>#<n>'; a run without a PR is 'author-pr:<KEY>:<run>'.
const PREFIX = 'author-pr:'
// Two runs that land on one PR give one row: the latest run's (date, then run id), at the first one's place.
const laterRun = (a, b) => (latestFirst(a, b) <= 0 ? a : b)
const latestById = (rows) => [...rows.reduce((m, r) => new Map(m).set(r.id, m.has(r.id) ? laterRun(m.get(r.id), r) : r), new Map()).values()]

// rows: every settled row; prs: Map 'repo#n' → PR record (GitHub reader); readAt: the collect time.
// Row order is kept; no-run PR rows come last.
export const linkAuthorPrs = (rows, prs, readAt) => {
  const fixClaimed = fixClaims(rows)
  const linked = linkRuns(rows.filter((r) => r.lane === 'author-pr'), prs, fixClaimed)
  const kept = latestById(rows.map((r) => linked.get(r) ?? r))
  const used = new Set(kept.filter((r) => r.lane === 'author-pr').map((r) => r.id.slice(PREFIX.length)))
  const unclaimed = [...prs.values()].filter((p) => !fixClaimed.has(prKey(p)))
  return withCoverage([...kept, ...noRunRows(rows, unclaimed, used, readAt)], prs)
}

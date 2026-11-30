// Settle: a direct fix (qa-wdio-fix-jobs) with no recorded PR finds its PR on GitHub. Pure.
// First by its approved plan digest (the PR body's ai-qa approval.authorizationDigest, exact, any date); else:
// ADR 0044's lesson: never depend on the agent remembering to record (pr-link events). A direct row
// without a PR claims the earliest web-dossier PR opened on or after its first activity (row date) and
// within 30 days, that changes one of its spec files (fix_plan.json spec paths, or the TC's spec path),
// else whose title or branch names the TC id. A PR any fix row or author run recorded is never claimed;
// each PR is claimed once, latest run first. A PR whose changed files are unread never matches by
// spec file (never guess). facts.prSource: 'recorded' (pr-link, or any fix row's own PR) or
// 'github-match' (this search).
// Runs before fixOutcome.mjs, so the outcome settles from the matched PR.
import { normalizePr } from './fixDirect.mjs'

const REPO = 'mstr-kiai/web-dossier'
const PR_JOIN_DAYS = 30
const day = (iso) => (iso ? String(iso).slice(0, 10) : null)
const after = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000
const prKey = (p) => `${p.repo}#${p.number}`
const earliest = (prs) => [...prs].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number)[0] ?? null
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const isDirect = (r) => r.lane === 'fix' && r.facts?.origin === 'direct'
const recordedOf = (r) => [r.facts.pr, ...(r.facts.prs ?? [])].map(normalizePr).filter(Boolean)
const hasPr = (r) => recordedOf(r).length > 0

// PRs already taken: every fix row's recorded PRs, and every author run's recorded PR.
const recordedClaims = (rows) => new Set(rows.flatMap((r) => {
  if (r.lane === 'fix') return recordedOf(r)
  return r.lane === 'author-pr' && r.facts?.prNumber && r.facts?.repo ? [`${r.facts.repo}#${r.facts.prNumber}`] : []
}))

// ── how a PR names a fix run ───────────────────────────────────────────────────
const specsOf = (facts) => [...(facts.specPaths ?? []), facts.specPath].filter((s) => typeof s === 'string' && s !== '')
const changesSpec = (specs) => (p) => Array.isArray(p.files) && specs.some((s) => p.files.includes(s))
const namesTc = (tc) => (p) => (p.tcs ?? []).includes(tc) || new RegExp(`(^|[^A-Za-z0-9])${escaped(tc)}(?![0-9_])`, 'i').test(p.headRefName ?? '')

const SEARCHES = Object.freeze([
  ['spec-files', (facts) => changesSpec(specsOf(facts))],
  ['tc', (facts) => namesTc(facts.tc)],
])

const inWindow = (row) => (p) => {
  const gap = after(row.date, day(p.createdAt))
  return gap >= 0 && gap <= PR_JOIN_DAYS
}

// Exact join: the PR body's ai-qa approval.authorizationDigest is one of the run's approved plan digests. It needs no
// date window, since a digest names exactly one approved plan.
const digestPr = (row, prList, claimed) => {
  const digests = new Set(row.facts.planDigests ?? [])
  if (digests.size === 0) return null
  const pr = earliest(prList.filter((p) => p.repo === REPO && !claimed.has(prKey(p)) && (p.planDigests ?? []).some((d) => digests.has(d))))
  return pr ? { pr, by: 'plan-digest' } : null
}

const searchedPr = (row, prList, claimed) => {
  const exact = digestPr(row, prList, claimed)
  if (exact) return exact
  const open = prList.filter((p) => p.repo === REPO && !claimed.has(prKey(p)) && inWindow(row)(p))
  return SEARCHES.reduce((found, [by, test]) => {
    if (found) return found
    const pr = earliest(open.filter(test(row.facts)))
    return pr ? { pr, by } : null
  }, null)
}

const matchedRow = (row, { pr, by }) => ({ ...row, facts: { ...row.facts, pr: prKey(pr), prs: [prKey(pr)], prSource: 'github-match', prMatchedBy: by } })
const latestFirst = (a, b) => b.date.localeCompare(a.date) || String(b.facts.tc).localeCompare(String(a.facts.tc))

// → Map row (by identity) → its matched row, for direct rows with no PR.
const matches = (rows, prList) => rows.filter((r) => isDirect(r) && !hasPr(r)).sort(latestFirst)
  .reduce(({ byRow, claimed }, row) => {
    const found = searchedPr(row, prList, claimed)
    if (!found) return { byRow, claimed }
    return { byRow: new Map(byRow).set(row, matchedRow(row, found)), claimed: new Set([...claimed, prKey(found.pr)]) }
  }, { byRow: new Map(), claimed: recordedClaims(rows) }).byRow

// Any fix row with its own PR, whatever its origin (an automation-review fix's draft PR too), holds
// that PR as recorded, so an author run's search never claims it (authorPrs.mjs fixClaims).
const markRecorded = (row) => (row.lane === 'fix' && hasPr(row) ?{ ...row, facts: { ...row.facts, prSource: 'recorded' } } : row)

// rows: every row after directFixes; prs: Map 'repo#n' → PR record (GitHub reader). Row order is kept.
export const matchFixPrs = (rows, prs) => {
  const byRow = matches(rows, [...prs.values()])
  return rows.map((r) => byRow.get(r) ?? markRecorded(r))
}

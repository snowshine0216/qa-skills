// qa-wdio-author metrics (METRICS-CATALOG §3) with the reason behind each unit (SPEC-unit-details
// §2.5). Pure. The units of author.merged are feature automation PRs (settle/authorPrs.mjs joins them):
// an author run that opened none is left out with its reason. A contract unit is one TC (§2.6).
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'
import { OUTSIDE, reasonFrom, splitLeftOut } from './unitReasons.mjs'

const tri = (value) => (value === null || value === undefined ? null : Boolean(value))
const hasPr = (r) => r.facts.pr !== null && r.facts.pr !== undefined
// Settle stores the PR number; a recorded PR missing from the GitHub read keeps the reader's 'repo#n'.
export const prLabel = (f) => (typeof f.pr === 'number' ? `${f.repo ?? '?'}#${f.pr}` : f.pr ?? null)

const NOT_RECORDED = '(the run did not record the PR)'
const JOINED_BY = Object.freeze({
  'spec-files': () => ` · joined by the run’s spec files ${NOT_RECORDED}`,
  key: () => ` · joined by the feature key in its title, body or branch ${NOT_RECORDED}`,
  tc: () => ` · joined by a TC id of the feature ${NOT_RECORDED}`,
  branch: () => ` · joined by the feature key in its branch name ${NOT_RECORDED}`,
  'feature-key': (f) => (f.featureHasRuns
    ? ` · not recorded by any qa-wdio-author run of ${f.key}: the first PR naming it`
    : ` · no qa-wdio-author run found: the first PR naming ${f.key}`),
})
const joinedBy = (f) => (Object.hasOwn(JOINED_BY, f.prJoinedBy ?? '') ? JOINED_BY[f.prJoinedBy](f) : '')
const unsettled = (f) => (typeof f.pr === 'number' ? '' : ', or not in the GitHub read')

const CHECKS = '(checks on the oldest commit that has any)'
const REASONS = Object.freeze({
  merged: (f) => `merged on ${f.mergedAt ?? 'an unknown day'}${joinedBy(f)}`,
  closed: (f) => `closed without merging${joinedBy(f)}`,
  open: (f) => `open: not merged yet${unsettled(f)}${joinedBy(f)}`,
  superseded: (f, later) => `superseded: ${prLabel(later.facts)} of ${f.key}${later.facts.runId ? ` (run ${later.facts.runId})` : ''}`,
  'no-pr': (f) => `no PR opened (run ${f.runStatus ?? 'status unknown'})`,
  'ci-green': () => `first CI run green ${CHECKS}`,
  'ci-red': () => `first CI run red ${CHECKS}`,
  'ci-pending': () => 'no finished check on the first commit yet',
  'tc-authored': (f, c) => `${c.coveredBy} changed ${c.specPath}`,
  'tc-not-authored': (f, c) => `no merged PR of ${f.key} changed ${c.specPath}`,
  'tc-no-spec': () => 'the contract gives no spec file for this TC',
  'tc-files-unread': (f, c) => `the changed files of ${(c.unreadFiles ?? []).join(', ')} could not be read, so ${c.specPath} is not known yet`,
})
const why = (r, code, ...args) => reasonFrom(REASONS, code, r.facts, ...args)

const MERGE_CODE = new Map([[true, 'merged'], [false, 'closed'], [null, 'open']])
const CI_CODE = new Map([[true, 'ci-green'], [false, 'ci-red'], [null, 'ci-pending']])

// A run with no PR: superseded by a PR of the same feature opened on or after it, else no PR.
const laterPrOf = (r, rows) => rows.filter((o) => hasPr(o) && o.facts.key === r.facts.key && o.date >= r.date)
  .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))[0] ?? null
const leftOutRun = (r, rows) => {
  const later = laterPrOf(r, rows)
  return unit(r, OUTSIDE, undefined, later ? why(r, 'superseded', later) : why(r, 'no-pr'))
}
// Why a PR row counts as merged, closed or open (the evidence panel shows it too); null without a PR.
export const mergedReason = (r) => (hasPr(r) ? why(r, MERGE_CODE.get(tri(r.facts.merged))) : null)
const prUnit = (r) => unit(r, tri(r.facts.merged), undefined, mergedReason(r))
const mergedUnits = (rows) => rows.map((r) => (hasPr(r) ? prUnit(r) : leftOutRun(r, rows)))

// One unit per contract TC, from the latest row naming it (a re-run repeats the contract); the TC
// rides along as the unit's detail (SPEC-unit-details §2.6).
const contractCode = (c) => {
  if (c.covered) return 'tc-authored'
  if (c.covered === null && (c.unreadFiles ?? []).length) return 'tc-files-unread'
  return c.specPath ? 'tc-not-authored' : 'tc-no-spec'
}
const contractHit = (c) => (contractCode(c) === 'tc-files-unread' ? null : Boolean(c.covered))
const contractUnit = (r, c) => unit(r, contractHit(c), undefined, why(r, contractCode(c), c),
  { tc: c.tc, purpose: c.purpose ?? null, specPath: c.specPath ?? null })
const runOrder = (a, b) => b.date.localeCompare(a.date) || String(b.facts.runId ?? '').localeCompare(String(a.facts.runId ?? '')) || b.id.localeCompare(a.id)
const latestPerTc = (rows) => [...rows].sort(runOrder)
  .flatMap((r) => (r.facts.contract ?? []).map((c) => ({ r, c })))
  .filter(({ c }, i, all) => all.findIndex((o) => o.c.tc === c.tc) === i)
const byTc = (a, b) => a.c.tc.localeCompare(b.c.tc, 'en', { numeric: true })
const contractUnits = (rows) => latestPerTc(rows).sort(byTc).map(({ r, c }) => contractUnit(r, c))

const authorRows = (rows) => byLane(rows, 'author-pr')

export const AUTHOR_METRICS = Object.freeze({
  'author.merged': (rows, ctx) => {
    const { units, leftOut } = splitLeftOut(mergedUnits(authorRows(rows)))
    return buildResult(catalogEntry('author.merged'), units, ctx, leftOut)
  },
  'author.first-ci-green': (rows, ctx) => buildResult(catalogEntry('author.first-ci-green'), authorRows(rows)
    .filter((r) => r.facts.merged === true).map((r) => unit(r, tri(r.facts.firstCiGreen), undefined, why(r, CI_CODE.get(tri(r.facts.firstCiGreen))))), ctx),
  'author.contract-coverage': (rows, ctx) => buildResult(catalogEntry('author.contract-coverage'), contractUnits(authorRows(rows)), ctx),
})

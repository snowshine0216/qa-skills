// Blame parsing, blamed changes and the delivery-blame row (SPEC-feature-delivery § 15.4, § 15.5). Pure.
// A blamed change is the merged PR (or, without one, the commit) that last touched some of the lines a fix PR
// changed, with the Jira keys of its title (the PR title, else the commit headline) and how many lines.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { deliveryKind } from '../../delivery/sourceIds.mjs'
import { storedHash } from '../jira/rows.mjs'
import { extractJiraKeys } from '../shared/jiraKeys.mjs'

export const DELIVERY_BLAME_LANE = 'delivery-blame'
export const MAX_CHANGES = 10

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isLine = (n) => Number.isInteger(n) && n >= 1
const OID_RE = /^[0-9a-f]{40}$/
const isRange = (r) => isObject(r) && isLine(r.startingLine) && isLine(r.endingLine) && OID_RE.test(r.commit?.oid ?? '')

// A GraphQL blame answer → [{ start, end, oid }], or null when it is malformed (no file at that commit too).
export const blameRanges = (value) => {
  const ranges = value?.data?.repository?.object?.blame?.ranges
  if (!Array.isArray(ranges) || !ranges.every(isRange)) return null
  return ranges.map((r) => ({ start: r.startingLine, end: r.endingLine, oid: r.commit.oid }))
}

// ranges, lines → Map oid → number of those lines it last touched (in first-seen order).
export const linesByOid = (ranges, lines) => lines.reduce((acc, line) => {
  const hit = ranges.find((r) => line >= r.start && line <= r.end)
  return hit ? new Map(acc).set(hit.oid, (acc.get(hit.oid) ?? 0) + 1) : acc
}, new Map())

const mergedPrs = (nodes) => (Array.isArray(nodes) ? nodes : [])
  .filter((p) => isObject(p) && p.state === 'MERGED' && Number.isInteger(p.number) && typeof p.title === 'string')
  .map(({ number, title, baseRefName }) => ({ number, title, baseRefName: baseRefName ?? null }))

const infoOf = (c) => ({
  committedAt: typeof c.committedDate === 'string' ? c.committedDate : null,
  headline: typeof c.messageHeadline === 'string' ? c.messageHeadline : null,
  prs: mergedPrs(c.associatedPullRequests?.nodes),
})

// A GraphQL commits answer (aliases c0, c1, … in oid order) → Map oid → { committedAt, headline, prs }.
export const commitInfos = (value, oids) => {
  const repo = value?.data?.repository ?? {}
  return new Map(oids.map((oid, i) => [oid, repo[`c${i}`]]).filter(([oid, c]) => isObject(c) && c.oid === oid).map(([oid, c]) => [oid, infoOf(c)]))
}

const hasKey = (text) => extractJiraKeys(text ?? '').length > 0

// The PR (the fix's base branch first) and the title whose keys count: the first merged PR title with a key; else
// the commit headline when it has one (a back-merge PR's title carries none, review 2026-11-26); else the first PR.
const titleOf = (info, baseRef) => {
  const prs = [...info.prs.filter((p) => p.baseRefName === baseRef), ...info.prs.filter((p) => p.baseRefName !== baseRef)]
  const keyed = prs.find((p) => hasKey(p.title))
  if (keyed) return { number: keyed.number, title: keyed.title }
  const first = prs[0] ?? null
  return { number: first?.number ?? null, title: hasKey(info.headline) ? info.headline : first?.title ?? info.headline }
}

const changeOf = (repo, baseRef) => ([oid, lines], infos) => {
  const info = infos.get(oid)
  const { number, title } = info ? titleOf(info, baseRef) : { number: null, title: null }
  return { repo, number, commit: oid, committedAt: info?.committedAt ?? null, title: title ?? null, keys: extractJiraKeys(title ?? ''), lines }
}

const later = (a, b) => (a && b ? (Date.parse(a) >= Date.parse(b) ? a : b) : a ?? b)
const groupKey = (c) => `${c.repo}#${c.number ?? c.commit}`
const byLines = (a, b) => b.lines - a.lines || groupKey(a).localeCompare(groupKey(b), 'en', { numeric: true })

const merge = (list) => [...Map.groupBy(list, groupKey).values()].map((group) => group.reduce((acc, c) => ({
  ...acc, committedAt: later(acc.committedAt, c.committedAt), lines: acc.lines + c.lines,
}))).sort(byLines)

// One fix PR: counts (Map oid → lines) and infos (commitInfos) → its blamed changes, per PR, most lines first.
export const changesOf = ({ repo, baseRef, counts, infos }) => merge([...counts].map((entry) => changeOf(repo, baseRef)(entry, infos)))

// The changes of several fix PRs of one defect → one list: the same PR (or commit) adds up its lines.
export const mergeChanges = (lists) => merge(lists.flat())

const statusOf = (fixes) => {
  if (!fixes.length) return 'no-fix-pr'
  return fixes.some((f) => f.changes.length) ? 'blamed' : 'no-lines'
}

// defect: { key, created }; fixes: [{ repo, number, url, mergedAt, base, files, lines, skipped, changes }].
export const blameRow = ({ defect, release, fixes, readAt }) => {
  const changes = mergeChanges(fixes.map((f) => f.changes))
  const facts = {
    defectKey: defect.key, release, status: statusOf(fixes),
    fixPrs: fixes.map(({ changes: _changes, ...fix }) => fix),
    blamed: changes.slice(0, MAX_CHANGES), blamedMore: Math.max(0, changes.length - MAX_CHANGES),
  }
  return {
    id: rowId(DELIVERY_BLAME_LANE, release, defect.key), lane: DELIVERY_BLAME_LANE, date: String(defect.created ?? readAt).slice(0, 10),
    project: defect.key.split('-')[0], view: null, job: null, model: null, facts,
    source: { kind: deliveryKind('github', release), ref: `github-blame:${defect.key}`, hash: storedHash(facts), readAt },
  }
}

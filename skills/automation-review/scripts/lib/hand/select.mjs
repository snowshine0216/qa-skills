// Hand-check selection (SPEC-hand-check "Selection"), pure.
// Input: this run's ready qa-test items and the open POSSIBLE PROD calls of earlier runs, each
// { kase (full form), packet (public form) }. One check per cluster: the representative is the
// cluster's first caseId (sorted) with every input resolved, else the first with the account
// resolved; the other members are its siblings and inherit its verdict. An earlier open call on a
// TC this run already checks is a sibling of that check (one browser check per TC). Clusters of
// earlier runs are grouped by that run's cluster. Owner decision B (2026-11-19): only an
// unresolved account BLOCKs a cluster at once (never dispatched); an unresolved open URL or step
// is dispatched with `unresolved` inputs and `warnings` (unresolved.mjs). Order: this run's checks
// first (by caseId), then the oldest open call; the first `maxCases` are selected, the rest
// deferred with the reason `cap`.
import { parseRunId, runIdOfCaseId, slug } from '../../../../../lib/qa-review/index.mjs'
import { blockingField, unresolvedInputs, unresolvedWarnings } from './unresolved.mjs'

const byCaseId = (a, b) => (a.kase.caseId < b.kase.caseId ? -1 : a.kase.caseId > b.kase.caseId ? 1 : 0)

const groupBy = (items, keyOf) => [...items.reduce((m, item) => {
  const key = keyOf(item)
  return new Map([...m, [key, [...(m.get(key) ?? []), item]]])
}, new Map()).values()]

const memberOf = (item) => ({ caseId: item.kase.caseId, caseKey: item.kase.caseKey, tcId: item.kase.tcId })

const canStart = (m) => blockingField(m.kase) === null
const fullyResolved = (m) => canStart(m) && unresolvedInputs(m.kase, m.packet).length === 0

const groupOf = (origin) => (members) => {
  const sorted = members.toSorted(byCaseId)
  const head = sorted.find(fullyResolved) ?? sorted.find(canStart) ?? sorted[0]
  const runId = runIdOfCaseId(head.kase.caseId)
  const unresolved = unresolvedInputs(head.kase, head.packet)
  return {
    ...memberOf(head), runId, reviewDate: parseRunId(runId)?.reviewDate ?? null, slug: slug(head.kase.caseId), origin,
    cluster: head.kase.cluster, kase: head.kase, packet: head.packet,
    siblings: sorted.filter((m) => m !== head).map(memberOf),
    unresolved, warnings: unresolvedWarnings(unresolved),
  }
}

const withEarlierSiblings = (groups, earlier) => groups.map((g) => {
  const caseKeys = new Set([g.caseKey, ...g.siblings.map((s) => s.caseKey)])
  const same = earlier.filter((e) => caseKeys.has(e.kase.caseKey)).toSorted(byCaseId).map(memberOf)
  return same.length === 0 ? g : { ...g, siblings: [...g.siblings, ...same] }
})

const oldestFirst = (a, b) => (a.reviewDate < b.reviewDate ? -1 : a.reviewDate > b.reviewDate ? 1 : a.caseId < b.caseId ? -1 : 1)

/**
 * @param {{ current: {kase, packet}[], earlier: {kase, packet}[], maxCases: number }} input
 * @returns {{ selected: object[], blocked: object[], deferred: object[] }} groups (see groupOf)
 */
export const selectHandChecks = ({ current, earlier, maxCases }) => {
  const own = groupBy(current, (i) => i.kase.cluster).map(groupOf('run')).toSorted((a, b) => (a.caseId < b.caseId ? -1 : 1))
  const ownKeys = new Set(current.map((i) => i.kase.caseKey))
  const rest = earlier.filter((e) => !ownKeys.has(e.kase.caseKey))
  const old = groupBy(rest, (i) => `${runIdOfCaseId(i.kase.caseId)} ${i.kase.cluster}`).map(groupOf('earlier')).toSorted(oldestFirst)
  const ordered = [...withEarlierSiblings(own, earlier.filter((e) => ownKeys.has(e.kase.caseKey))), ...old]
  const blocked = ordered.filter((g) => !canStart(g)).map((g) => ({ ...g, verdict: `BLOCKED (unresolved ${blockingField(g.kase)})` }))
  const runnable = ordered.filter(canStart)
  return {
    selected: runnable.slice(0, maxCases),
    blocked,
    deferred: runnable.slice(maxCases).map((g) => ({ ...g, reason: 'cap' })),
  }
}

const publicGroup = (g) => ({
  caseId: g.caseId, tcId: g.tcId, slug: g.slug, origin: g.origin, siblings: g.siblings.map((s) => s.caseId),
  ...(g.verdict ? { verdict: g.verdict } : {}), ...(g.reason ? { reason: g.reason } : {}),
  ...(g.unresolved?.length > 0 ? { unresolved: g.unresolved.map((u) => u.field), warnings: [...g.warnings] } : {}),
})

/** The selection as run.json keeps it: ids, unresolved field names and warnings (no case, no packet, no secret). */
export const publicSelection = (s) => ({
  selected: s.selected.map(publicGroup), blocked: s.blocked.map(publicGroup), deferred: s.deferred.map(publicGroup),
})

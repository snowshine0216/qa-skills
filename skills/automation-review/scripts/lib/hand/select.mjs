// Hand-check selection (SPEC-hand-check "Selection"), pure.
// Input: this run's ready qa-test items and the open POSSIBLE PROD calls of earlier runs, each
// { kase (full form), packet (public form) }. One check per cluster: the representative is the
// cluster's first caseId (sorted) with every input resolved, else the first with the account
// resolved; the other members are its siblings and inherit its verdict. One browser check per TC:
// an earlier open call on a TC this run already checks is a sibling of that check; the other
// earlier calls are first collapsed by TC (#1264): the TC's newest call (latest reviewDate, then
// the later run of that day, then caseId) stands for the TC and its older calls become siblings
// of the check that covers it. Those newest calls are grouped by their run's cluster. Owner
// decision B (2026-11-19): only an unresolved account BLOCKs a cluster at once (never
// dispatched); an unresolved open URL or step is dispatched with `unresolved` inputs and
// `warnings` (unresolved.mjs). Order: this run's checks first (by caseId), then the earlier checks
// by their oldest call (siblings included), oldest first. Every runnable check is selected
// (Clarified 2026-11-22, batches not a cap): `hand` splits the selection into batches (batch.mjs).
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

const runOf = (caseId) => parseRunId(runIdOfCaseId(caseId))
const dateOf = (caseId) => runOf(caseId)?.reviewDate ?? ''

// Newest call first: latest reviewDate, then the later run of that day (-2 after -1), then caseId.
const newestFirst = (a, b) => {
  const [x, y] = [runOf(a.kase.caseId), runOf(b.kase.caseId)]
  if (x?.reviewDate !== y?.reviewDate) return (x?.reviewDate ?? '') < (y?.reviewDate ?? '') ? 1 : -1
  if (x?.n !== y?.n) return (x?.n ?? 0) < (y?.n ?? 0) ? 1 : -1
  return -byCaseId(a, b)
}

// One item per TC (#1264): its newest call, carrying the TC's older calls in `older`.
const newestPerTc = (items) => groupBy(items, (i) => i.kase.caseKey).map((calls) => {
  const [newest, ...older] = calls.toSorted(newestFirst)
  return { ...newest, older }
})

const groupOf = (origin) => (members) => {
  const sorted = members.toSorted(byCaseId)
  const head = sorted.find(fullyResolved) ?? sorted.find(canStart) ?? sorted[0]
  const older = members.flatMap((m) => m.older ?? []).toSorted(byCaseId)
  const runId = runIdOfCaseId(head.kase.caseId)
  const unresolved = unresolvedInputs(head.kase, head.packet)
  return {
    ...memberOf(head), runId, reviewDate: parseRunId(runId)?.reviewDate ?? null, slug: slug(head.kase.caseId), origin,
    cluster: head.kase.cluster, kase: head.kase, packet: head.packet,
    siblings: [...sorted.filter((m) => m !== head), ...older].map(memberOf),
    unresolved, warnings: unresolvedWarnings(unresolved),
  }
}

const withEarlierSiblings = (groups, earlier) => groups.map((g) => {
  const caseKeys = new Set([g.caseKey, ...g.siblings.map((s) => s.caseKey)])
  const same = earlier.filter((e) => caseKeys.has(e.kase.caseKey)).toSorted(byCaseId).map(memberOf)
  return same.length === 0 ? g : { ...g, siblings: [...g.siblings, ...same] }
})

// The review date of a group's oldest call, its siblings included (#1264).
const oldestDate = (g) => [g.caseId, ...g.siblings.map((s) => s.caseId)].map(dateOf).toSorted()[0]

const oldestFirst = (a, b) => {
  const [x, y] = [oldestDate(a), oldestDate(b)]
  return x < y ? -1 : x > y ? 1 : a.caseId < b.caseId ? -1 : 1
}

/**
 * @param {{ current: {kase, packet}[], earlier: {kase, packet}[] }} input
 * @returns {{ selected: object[], blocked: object[] }} groups (see groupOf), selected in dispatch order
 */
export const selectHandChecks = ({ current, earlier }) => {
  const own = groupBy(current, (i) => i.kase.cluster).map(groupOf('run')).toSorted((a, b) => (a.caseId < b.caseId ? -1 : 1))
  const ownKeys = new Set(current.map((i) => i.kase.caseKey))
  const rest = newestPerTc(earlier.filter((e) => !ownKeys.has(e.kase.caseKey)))
  const old = groupBy(rest, (i) => `${runIdOfCaseId(i.kase.caseId)} ${i.kase.cluster}`).map(groupOf('earlier')).toSorted(oldestFirst)
  const ordered = [...withEarlierSiblings(own, earlier.filter((e) => ownKeys.has(e.kase.caseKey))), ...old]
  const blocked = ordered.filter((g) => !canStart(g)).map((g) => ({ ...g, verdict: `BLOCKED (unresolved ${blockingField(g.kase)})` }))
  return { selected: ordered.filter(canStart), blocked }
}

const publicGroup = (g) => ({
  caseId: g.caseId, tcId: g.tcId, slug: g.slug, origin: g.origin, siblings: g.siblings.map((s) => s.caseId),
  ...(g.verdict ? { verdict: g.verdict } : {}),
  ...(g.unresolved?.length > 0 ? { unresolved: g.unresolved.map((u) => u.field), warnings: [...g.warnings] } : {}),
})

/** The selection as run.json keeps it: ids, unresolved field names and warnings (no case, no packet, no secret). */
export const publicSelection = (s) => ({ selected: s.selected.map(publicGroup), blocked: s.blocked.map(publicGroup) })

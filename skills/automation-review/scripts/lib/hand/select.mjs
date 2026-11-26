// Hand-check selection (SPEC-hand-check "Selection"), pure.
// Input: this run's ready qa-test items and the open POSSIBLE PROD calls of earlier runs, each
// { kase (full form), packet (public form) }. One check per cluster: the representative is the
// cluster's first caseId (sorted) with every input resolved, else the first with the account
// resolved; the other members are its siblings and inherit its verdict. One browser check per TC:
// an earlier open call on a TC this run already checks is a sibling of that check; the other
// earlier calls are first collapsed by TC (#1264): one call stands for the TC, as groupOf picks a
// cluster's head (the newest fully resolved call, else the newest with the account resolved, else
// the newest; newest = latest reviewDate, then the later run of that day, then caseId, so a newest
// call with an unresolved account never BLOCKs a TC that has a call that can start) and its other
// calls become siblings of the check that covers it. Those calls are grouped by their run's cluster. Owner
// decision B (2026-11-19): only an unresolved account BLOCKs a cluster at once (never
// dispatched); an unresolved open URL or step is dispatched with `unresolved` inputs and
// `warnings` (unresolved.mjs). Order: this run's checks first (by caseId), then the earlier checks
// by their oldest call (siblings included), oldest first. Every runnable check is selected
// (Clarified 2026-11-22, batches not a cap): `hand` splits the selection into batches (batch.mjs).
// Cleared calls (owner decision A, #1263; splitCleared, applied by inputs.mjs before any earlier
// call is read): an earlier open call with a clearance Outcome is neither checked nor a sibling; the
// selection lists it in `cleared` with `cleared by CI pass (<passRun>, <attribution>)`.
// `hand --include-cleared` keeps a product-changed-only, neither or unknown clearance; a clearance
// whose spec changed (both, test-changed-only) is never checked.
import { parseRunId, runIdOfCaseId, slug } from '../../../../../lib/qa-review/index.mjs'
import { clearanceOf } from '../outcomes/openCalls.mjs'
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

// The call that stands for a set: the first fully resolved, else the first that can start, else the first.
const headOf = (calls) => calls.find(fullyResolved) ?? calls.find(canStart) ?? calls[0]

// One item per TC (#1264): headOf its calls taken newest first (the newest fully resolved, else the newest that can
// start, else the newest), carrying the TC's other calls in `others`.
const onePerTc = (items) => groupBy(items, (i) => i.kase.caseKey).map((calls) => {
  const sorted = calls.toSorted(newestFirst)
  const head = headOf(sorted)
  return { ...head, others: sorted.filter((c) => c !== head) }
})

const groupOf = (origin) => (members) => {
  const sorted = members.toSorted(byCaseId)
  const head = headOf(sorted)
  const others = members.flatMap((m) => m.others ?? []).toSorted(byCaseId)
  const runId = runIdOfCaseId(head.kase.caseId)
  const unresolved = unresolvedInputs(head.kase, head.packet)
  return {
    ...memberOf(head), runId, reviewDate: parseRunId(runId)?.reviewDate ?? null, slug: slug(head.kase.caseId), origin,
    cluster: head.kase.cluster, kase: head.kase, packet: head.packet,
    siblings: [...sorted.filter((m) => m !== head), ...others].map(memberOf),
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

// A clearance whose spec changed between the failing and the passing build: the failing run's spec
// is no longer the contract, so the call is never hand-checked, --include-cleared or not.
const SPEC_CHANGED = Object.freeze(['both', 'test-changed-only'])

const clearedEntry = ({ call, clearance }) => ({
  caseId: call.id, tcId: call.tcId, passRun: clearance.passRun ?? null, attribution: clearance.attribution ?? null,
  reason: `cleared by CI pass (${clearance.passRun ?? 'unknown'}, ${clearance.attribution ?? 'unknown'})`,
})

const isChecked = (includeCleared) => ({ clearance }) => clearance === null || (includeCleared && !SPEC_CHANGED.includes(clearance.attribution))

/**
 * Owner decision A (2026-11-26, #1263): an earlier open call with a clearance Outcome (a CI pass after
 * its failure) is not hand-checked; it is listed as cleared with its reason. includeCleared keeps a
 * product-changed-only, neither or unknown clearance (checked as before); never a spec change.
 * @param {{ calls: object[] (open calls), outcomes: object[], includeCleared?: boolean }} input
 * @returns {{ calls: object[], cleared: { caseId, tcId, passRun, attribution, reason }[] }}
 */
export const splitCleared = ({ calls, outcomes, includeCleared = false }) => {
  const read = calls.map((call) => ({ call, clearance: clearanceOf(call, outcomes) }))
  const checked = isChecked(includeCleared)
  return { calls: read.filter(checked).map((r) => r.call), cleared: read.filter((r) => !checked(r)).map(clearedEntry) }
}

/**
 * @param {{ current: {kase, packet}[], earlier: {kase, packet}[], cleared?: object[] (splitCleared) }} input
 * @returns {{ selected: object[], blocked: object[], cleared: object[] }} groups (see groupOf), selected in dispatch order
 */
export const selectHandChecks = ({ current, earlier, cleared = [] }) => {
  const own = groupBy(current, (i) => i.kase.cluster).map(groupOf('run')).toSorted((a, b) => (a.caseId < b.caseId ? -1 : 1))
  const ownKeys = new Set(current.map((i) => i.kase.caseKey))
  const rest = onePerTc(earlier.filter((e) => !ownKeys.has(e.kase.caseKey)))
  const old = groupBy(rest, (i) => `${runIdOfCaseId(i.kase.caseId)} ${i.kase.cluster}`).map(groupOf('earlier')).toSorted(oldestFirst)
  const ordered = [...withEarlierSiblings(own, earlier.filter((e) => ownKeys.has(e.kase.caseKey))), ...old]
  const blocked = ordered.filter((g) => !canStart(g)).map((g) => ({ ...g, verdict: `BLOCKED (unresolved ${blockingField(g.kase)})` }))
  return { selected: ordered.filter(canStart), blocked, cleared: [...cleared] }
}

const publicGroup = (g) => ({
  caseId: g.caseId, tcId: g.tcId, slug: g.slug, origin: g.origin, siblings: g.siblings.map((s) => s.caseId),
  ...(g.verdict ? { verdict: g.verdict } : {}),
  ...(g.unresolved?.length > 0 ? { unresolved: g.unresolved.map((u) => u.field), warnings: [...g.warnings] } : {}),
})

/** The selection as run.json keeps it: ids, unresolved field names and warnings, the cleared calls (no case, no packet, no secret). */
export const publicSelection = (s) => ({
  selected: s.selected.map(publicGroup), blocked: s.blocked.map(publicGroup), cleared: (s.cleared ?? []).map((c) => ({ ...c })),
})

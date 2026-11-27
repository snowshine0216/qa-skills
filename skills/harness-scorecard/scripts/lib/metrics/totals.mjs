// cost.total:<function> and time.active-total:<function> (SPEC-by-function §3-4). Pure.
// Spend: session-usage rows on or after RECEIPTS_SINCE, inside the filter, that stamped a skill of
// the function. A session with run-cost rows of the function (SPEC-verify-areview-cost §3 rule 2,
// §4.8, sessionSplit.mjs) pays it only its runs' totals and the parts wholly its own; usage outside
// every run window is never spend and is listed in notes.outsideRunWindows; parts shared with
// another function are listed as sharedAcross. Any other session follows the whole-session rule:
// it counts when its stamped skills all belong to the function (owner 2026-11-16), and one whose
// skills span functions counts for none and is listed as sharedAcross. Reported or priced values
// only (D1, sessionSpend.mjs; priced ones are counted in pricedSessions): unknown lowers coverage,
// never adds 0. Generic over FUNCTIONS: a run of a skill no function owns is listed, never dropped.
import { catalogEntry } from './catalog.mjs'
import { RECEIPTS_SINCE } from './costSkills.mjs'
import { FUNCTIONS, isReleaseScoped, runSkillsOf } from './functions.mjs'
import { partialReasons, requiredError } from './result.mjs'
import { hasSessionUsd, isPricedSession } from './sessionSpend.mjs'
import { runCostBySession, runRowsOf, splitSession } from './sessionSplit.mjs'
import { isAdoptedSkill } from '../readers/usage/adopted.mjs'
import { hasTaskSource, taskOnlyTotal, taskPart } from './taskTotals.mjs'
import { MIXED_TOTAL_FUNCTIONS } from './taskCost.mjs'

const MEASURES = Object.freeze({
  'cost.total': { has: (s) => hasSessionUsd(s.facts), amount: (s) => s.facts.costUsd, split: 'costUsd', field: 'costUsd', coverage: 'COST_COVERAGE', none: 'COST_NOT_REPORTED' },
  'time.active-total': { has: (s) => Number.isFinite(s.facts.activeMs), amount: (s) => s.facts.activeMs, split: 'activeMs', field: 'activeMs', coverage: 'TIME_COVERAGE', none: 'TIME_NOT_REPORTED' },
})

const skillsOf = (session) => (session.facts.runs ?? []).map((r) => r.skill).filter(Boolean)

// sessions: session-usage rows; own: the function's stamp skills → { members, shared } (whole-session rule).
export const membership = (sessions, own) => {
  const named = sessions.filter((s) => skillsOf(s).length > 0)
  return {
    members: named.filter((s) => skillsOf(s).every((skill) => own.has(skill))),
    shared: named.filter((s) => skillsOf(s).some((skill) => own.has(skill)) && !skillsOf(s).every((skill) => own.has(skill))),
  }
}

// The session rows a function total can count: on or after RECEIPTS_SINCE and inside the filter.
export const sessionsInSpan = (rows, keep) => rows.filter((r) => r.lane === 'session-usage' && r.date >= RECEIPTS_SINCE && keep(r))

// Every function's run skills: a run-cost row of a skill none owns is listed, never dropped.
export const ownedRunSkills = (functions = FUNCTIONS) => new Set(functions.flatMap((f) => [...runSkillsOf(f)]))

// rows: ledger rows; keep: the filter; own: the function's run skills; owned: ownedRunSkills() →
// { members, shared } by the whole-session rule, and split: [{ row, split }] for the sessions its
// run-cost rows pay (sessionSplit.mjs).
export const spendMembership = (rows, keep, own, owned = ownedRunSkills()) => {
  const bySession = runCostBySession(rows)
  const touched = sessionsInSpan(rows, keep).filter((s) => skillsOf(s).some((skill) => own.has(skill)))
  const read = touched.map((row) => ({ row, split: splitSession({ runRows: runRowsOf(bySession, row), own, owned }) }))
  const { members, shared } = membership(read.filter((s) => s.split === null).map((s) => s.row), own)
  return { members, shared, split: read.filter((s) => s.split !== null) }
}

const sum = (sessions, m) => sessions.filter(m.has).reduce((total, s) => total + m.amount(s), 0)
const splitHas = (m) => (s) => s.split[m.split] !== null
const splitSum = (split, m) => split.filter(splitHas(m)).reduce((total, s) => total + s.split[m.split], 0)

const pricedOf = (members, split) => {
  const priced = members.filter((s) => isPricedSession(s.facts))
  const pricedSplit = split.filter((s) => s.split.priced && s.split.costUsd !== null)
  return { sessions: priced.length + pricedSplit.length, costUsd: priced.reduce((total, s) => total + s.facts.costUsd, 0) + splitSum(pricedSplit, MEASURES['cost.total']) }
}

const stateOf = (entry, m, { counted, n, k, value }, ctx) => {
  const error = requiredError(entry, counted, ctx.sources)
  if (error) return { state: 'error', reason: error, reasons: [] }
  if (n === 0) return { state: 'unavailable', reason: 'NO_SESSIONS', reasons: [] }
  if (k === 0) return { state: 'unavailable', reason: m.none, reasons: [] }
  const reasons = [...partialReasons(entry, ctx.sources, ctx.quarantinedInScope ?? 0), ...(k < n ? [`${m.coverage}:${k}/${n}`] : [])]
  return { state: reasons.length ? 'partial' : 'ok', reason: null, reasons, value }
}

// Whole-session shared sessions, then split sessions with a part (or a run) another function shares.
const sharedAcrossOf = (shared, split, m) => {
  const listed = split.filter((s) => s.split.across.listed)
  const splitAmount = m.split === 'costUsd' ? listed.reduce((total, s) => total + (s.split.across.costUsd ?? 0), 0) : 0
  return { sessions: shared.length + listed.length, [m.field]: sum(shared, m) + splitAmount, sessionIds: [...shared, ...listed.map((s) => s.row)].map((s) => s.id) }
}

const outsideOf = (split) => {
  const outside = split.filter((s) => (s.split.outsideUsd ?? 0) > 0)
  return { sessions: outside.length, costUsd: outside.reduce((total, s) => total + s.split.outsideUsd, 0) }
}

const unitsOf = (members, split, m) => [
  ...members.map((s) => ({ rowId: s.id, hit: m.has(s), corrected: false, source: s.source, row: s })),
  ...split.map((s) => ({ rowId: s.row.id, hit: splitHas(m)(s), corrected: false, source: s.row.source, row: s.row, split: s.split })),
]

// Stamp skills a function's sessions pay: an adopted skill's stages are read from its task metrics instead.
const sessionSkillsOf = (fn) => new Set([...runSkillsOf(fn)].filter((skill) => !isAdoptedSkill(skill)))

const sessionTotalMetricFor = (metric, fn, functions) => (rows, ctx) => {
  const entry = catalogEntry(`${metric}:${fn.id}`)
  const m = MEASURES[metric]
  const { members, shared, split } = spendMembership(rows, ctx.unitFilter ?? (() => true), sessionSkillsOf(fn), ownedRunSkills(functions))
  const counts = { counted: [...members, ...split], n: members.length + split.length, k: members.filter(m.has).length + split.filter(splitHas(m)).length, value: sum(members, m) + splitSum(split, m) }
  const { value = null, ...state } = stateOf(entry, m, counts, ctx)
  return {
    metricId: entry.id, kind: entry.kind, ...state, value, k: counts.k, n: counts.n,
    pending: null, ci: null, count: null, corrected: 0, lastGood: null, unitCount: counts.n,
    sharedAcross: sharedAcrossOf(shared, split, m),
    notes: { outsideRunWindows: outsideOf(split), splitSessions: split.length },
    ...(metric === 'cost.total' ? { pricedSessions: pricedOf(members, split) } : {}),
    ...(ctx.includeUnits ? { units: unitsOf(members, split, m) } : {}),
  }
}

// Automation fix: the direct sessions plus the task metrics of its automation-review fixes; New feature test: its
// plan / run / author sessions plus the qa-test-explore explore_run records (X7b). A part with nothing to show
// leaves the other as it is; both parts add their value, k and n.
const mixedTotal = (metric, fn, functions) => {
  const sessions = sessionTotalMetricFor(metric, fn, functions)
  return (rows, ctx) => {
    const own = sessions(rows, ctx)
    const part = taskPart(metric, fn, rows, ctx)
    if (part.n === 0 || own.state === 'error') return own
    if (own.state === 'unavailable' && own.reason === 'NO_SESSIONS') return taskOnlyTotal(metric, fn)(rows, ctx)
    const k = own.k + part.k
    const n = own.n + part.n
    const complete = k === n || metric === 'time.active-total'
    return { ...own, value: (own.value ?? 0) + part.amount, k, n, unitCount: n, state: own.state === 'partial' || !complete ? 'partial' : own.state,
      reasons: [...own.reasons.filter((r) => !/^(COST|TIME)_COVERAGE:/.test(r)), ...(complete ? [] : [`${MEASURES[metric].coverage?.code ?? 'COST_COVERAGE'}:${k}/${n}`])],
      notes: { ...own.notes, taskRecords: part.n } }
  }
}

export const totalMetricFor = (metric, fn, functions = FUNCTIONS) => {
  if (!hasTaskSource(fn)) return sessionTotalMetricFor(metric, fn, functions)
  return MIXED_TOTAL_FUNCTIONS.includes(fn.id) ? mixedTotal(metric, fn, functions) : taskOnlyTotal(metric, fn)
}

// A function with no skill keys (Feature delivery) has no sessions, so no totals.
export const TOTAL_METRICS = Object.freeze(Object.fromEntries(FUNCTIONS.filter((fn) => !isReleaseScoped(fn)).flatMap((fn) =>
  Object.keys(MEASURES).map((metric) => [`${metric}:${fn.id}`, totalMetricFor(metric, fn)]))))

export const TOTAL_IDS = Object.freeze(Object.keys(TOTAL_METRICS))

// cost.total:<function> and time.active-total:<function> (SPEC-by-function §3-4). Pure.
// Members: session-usage rows on or after RECEIPTS_SINCE, inside the filter, whose stamped skills
// all belong to the function, so a session that ran two skills of one function counts for it
// (owner 2026-11-16). A session whose skills span functions counts for none and is listed as
// sharedAcross. Reported or priced values only (D1, sessionSpend.mjs; the priced ones are counted in
// pricedSessions): a session with neither lowers coverage, never adds 0.
import { catalogEntry } from './catalog.mjs'
import { RECEIPTS_SINCE } from './costSkills.mjs'
import { FUNCTIONS, runSkillsOf } from './functions.mjs'
import { partialReasons, requiredError } from './result.mjs'
import { hasSessionUsd, isPricedSession } from './sessionSpend.mjs'

const MEASURES = Object.freeze({
  'cost.total': { has: (s) => hasSessionUsd(s.facts), amount: (s) => s.facts.costUsd, field: 'costUsd', coverage: 'COST_COVERAGE', none: 'COST_NOT_REPORTED' },
  'time.active-total': { has: (s) => Number.isFinite(s.facts.activeMs), amount: (s) => s.facts.activeMs, field: 'activeMs', coverage: 'TIME_COVERAGE', none: 'TIME_NOT_REPORTED' },
})

const skillsOf = (session) => (session.facts.runs ?? []).map((r) => r.skill).filter(Boolean)

// sessions: session-usage rows; own: the function's stamp skills → { members, shared }.
export const membership = (sessions, own) => {
  const named = sessions.filter((s) => skillsOf(s).length > 0)
  return {
    members: named.filter((s) => skillsOf(s).every((skill) => own.has(skill))),
    shared: named.filter((s) => skillsOf(s).some((skill) => own.has(skill)) && !skillsOf(s).every((skill) => own.has(skill))),
  }
}

// The session rows a function total can count: on or after RECEIPTS_SINCE and inside the filter.
export const sessionsInSpan = (rows, keep) => rows.filter((r) => r.lane === 'session-usage' && r.date >= RECEIPTS_SINCE && keep(r))

const sum = (sessions, m) => sessions.filter(m.has).reduce((total, s) => total + m.amount(s), 0)

const pricedOf = (members) => {
  const priced = members.filter((s) => isPricedSession(s.facts))
  return { sessions: priced.length, costUsd: priced.reduce((total, s) => total + s.facts.costUsd, 0) }
}

const stateOf = (entry, m, members, ctx) => {
  const error = requiredError(entry, members, ctx.sources)
  if (error) return { state: 'error', reason: error, reasons: [] }
  if (members.length === 0) return { state: 'unavailable', reason: 'NO_SESSIONS', reasons: [] }
  const k = members.filter(m.has).length
  if (k === 0) return { state: 'unavailable', reason: m.none, reasons: [] }
  const reasons = [...partialReasons(entry, ctx.sources, ctx.quarantinedInScope ?? 0), ...(k < members.length ? [`${m.coverage}:${k}/${members.length}`] : [])]
  return { state: reasons.length ? 'partial' : 'ok', reason: null, reasons, value: sum(members, m) }
}

const totalMetric = (metric, fn) => (rows, ctx) => {
  const entry = catalogEntry(`${metric}:${fn.id}`)
  const m = MEASURES[metric]
  const keep = ctx.unitFilter ?? (() => true)
  const { members, shared } = membership(sessionsInSpan(rows, keep), runSkillsOf(fn))
  const { value = null, ...state } = stateOf(entry, m, members, ctx)
  return {
    metricId: entry.id, kind: entry.kind, ...state, value, k: members.filter(m.has).length, n: members.length,
    pending: null, ci: null, count: null, corrected: 0, lastGood: null, unitCount: members.length,
    sharedAcross: { sessions: shared.length, [m.field]: sum(shared, m), sessionIds: shared.map((s) => s.id) },
    ...(metric === 'cost.total' ? { pricedSessions: pricedOf(members) } : {}),
    ...(ctx.includeUnits ? { units: members.map((s) => ({ rowId: s.id, hit: m.has(s), corrected: false, source: s.source, row: s })) } : {}),
  }
}

export const TOTAL_METRICS = Object.freeze(Object.fromEntries(FUNCTIONS.flatMap((fn) =>
  Object.keys(MEASURES).map((metric) => [`${metric}:${fn.id}`, totalMetric(metric, fn)]))))

export const TOTAL_IDS = Object.freeze(Object.keys(TOTAL_METRICS))

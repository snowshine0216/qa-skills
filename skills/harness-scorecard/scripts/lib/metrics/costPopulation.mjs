// Who is in a skill's cost population (SPEC-stage-2-receipts §5, METRICS-CATALOG §3 "Cost").
// Pure. Input: the success metric's units ({ rowId, hit, row }, hit null = pending), the
// `session-usage` rows, and the row filter. Spend is counted per SESSION, never per row.
// Everything here is the per-skill view: a row's sessions are only those of this skill
// (settle's facts.usage summarises every session on the row and is not read here).
import { runSkillOf } from '../readers/usage/stamps.mjs'
import { RECEIPTS_SINCE } from './costSkills.mjs'
import { TOKEN_STATUSES, hasSessionUsd, isPricedSession } from './sessionSpend.mjs'

const SPEND_CLASSES = ['single', 'shared-skill'] // §4.3: shared-cross-skill is never skill spend

// A session's tokens: the four categories are disjoint (reader contract); any null = unknown.
export const sessionTokens = (facts) => {
  const t = facts.tokens
  if (!t) return null
  const parts = [t.input, t.output, t.cacheRead, t.cacheCreation]
  return parts.every(Number.isFinite) ? parts.reduce((sum, n) => sum + n, 0) : null
}

const hasUsd = (s) => hasSessionUsd(s.facts)
const hasTokens = (s) => TOKEN_STATUSES.includes(s.facts.status) && sessionTokens(s.facts) !== null
const hasActive = (s) => Number.isFinite(s.facts.activeMs)
const spends = (s) => SPEND_CLASSES.includes(s.facts.attribution.class)

// A review session and a hand-check session can touch the same pipeline rows: a session belongs to
// the skill whose run it stamped. A session that names no run skill (old fixtures) is not excluded. A row stored before a
// skill rename names the old skill; it is read as the current one, and a qa-wdio-fix-jobs stamp in an
// automation-review fix folder as that fix (stamps.mjs runSkillOf).
const skillsOf = (session) => (session.facts.runs ?? []).filter((r) => r.skill).map((r) => runSkillOf(r.skill, r.runDir))
const otherSkill = (session, runSkill) => Boolean(runSkill) && skillsOf(session).length > 0 && !skillsOf(session).includes(runSkill)
const ownSkill = (session, runSkill) => Boolean(runSkill) && skillsOf(session).includes(runSkill)

// One stamped run = one (skill, run folder); a session that names no run is one run of its own.
const runKeysOf = (session) => {
  const runs = session.facts.runs ?? []
  return runs.length ? runs.map((r) => `${runSkillOf(r.skill, r.runDir)}\u0000${r.runDir}`) : [session.id]
}

// Why a session with success units is (not) skill spend, checked in order. Only rows that are
// units of the success metric count; other rows it stamped (plan scenarios, bounced fixes) are ignored.
const unitVerdict = (session, units, keep, runSkill) => {
  if (otherSkill(session, runSkill)) return 'otherSkill'
  if (session.facts.attribution.class === 'shared-cross-skill') return 'crossSkill'
  if (!spends(session)) return 'unattributed'
  if (!units.every((u) => keep(u.row))) return 'outsideFilter'
  if (units.some((u) => u.row.date < RECEIPTS_SINCE)) return 'beforeReceipts'
  if (units.some((u) => u.hit === null)) return 'pending'
  return 'eligible'
}

// §5.3 "spend on failed runs counts": a session of this skill that matched no success unit (a
// qa-test-run run with no findings) is spend with 0 successes, judged by the session row itself,
// unless one of its runs is stamped by a session of this skill that has a pending unit.
const noUnitVerdict = (session, keep, pendingRuns) => {
  if (session.facts.attribution.class === 'shared-cross-skill') return 'crossSkill'
  if (!keep(session)) return 'outsideFilter'
  if (session.date < RECEIPTS_SINCE) return 'beforeReceipts'
  if (runKeysOf(session).some((k) => pendingRuns.has(k))) return 'pending'
  return 'eligible'
}

const relevantSessions = (sessionRows, unitById, keep, runSkill) => {
  const all = sessionRows
    .filter((s) => s.facts?.attribution)
    .map((s) => ({ row: s, units: s.facts.attribution.rowIds.map((id) => unitById.get(id)).filter(Boolean) }))
  const withUnits = all.filter((s) => s.units.length > 0).map((s) => ({ ...s, verdict: unitVerdict(s.row, s.units, keep, runSkill) }))
  const pendingRuns = new Set(withUnits.filter((s) => s.verdict === 'pending').flatMap((s) => runKeysOf(s.row)))
  const noUnits = all.filter((s) => s.units.length === 0 && ownSkill(s.row, runSkill)).map((s) => ({ ...s, verdict: noUnitVerdict(s.row, keep, pendingRuns) }))
  return [...withUnits, ...noUnits]
}

// This skill's sessions on each unit row.
const sessionsByRow = (sessions, runSkill) => sessions
  .filter((s) => !otherSkill(s.row, runSkill))
  .reduce((map, s) => s.units.reduce((m, u) => new Map(m).set(u.rowId, [...(m.get(u.rowId) ?? []), s.row]), map), new Map())

// A run row is complete for a measure when it has ≥1 session of this skill and every one of them
// is skill spend with that measure: spec §5.1 "covered runs".
const completeFor = (byRow, has) => (u) => {
  const mine = byRow.get(u.rowId) ?? []
  return mine.length > 0 && mine.every((s) => spends(s) && has(s))
}

// A session counts toward a measure when it has the measure itself and every run it paid for
// is complete in it. A session with no unit pays for no row, so it counts on its own measure.
const counted = (eligible, complete, has) => {
  const own = eligible.filter((s) => has(s.row))
  return { sessions: own.filter((s) => s.units.every(complete)), incomplete: own.filter((s) => !s.units.every(complete)).length, notReported: eligible.length - own.length }
}

const totalsOf = ({ sessions, incomplete, notReported }, amountOf) => {
  const units = [...new Map(sessions.flatMap((s) => s.units).map((u) => [u.rowId, u])).values()]
  return {
    amount: sessions.reduce((sum, s) => sum + amountOf(s.row), 0), sessions, units,
    successes: units.filter((u) => u.hit === true).length, runs: new Set(sessions.flatMap((s) => runKeysOf(s.row))).size, incomplete, notReported,
    priced: sessions.filter((s) => isPricedSession(s.row.facts)).length,
  }
}

const countBy = (list, key) => list.filter((s) => s.verdict === key).length

const crossSkillOf = (sessions, keep) => {
  const cross = sessions.filter((s) => s.verdict === 'crossSkill' && s.units.some((u) => keep(u.row)))
  return { sessions: cross.length, costUsd: cross.filter((s) => hasUsd(s.row)).reduce((sum, s) => sum + s.row.facts.costUsd, 0), sessionIds: cross.map((s) => s.row.id) }
}

export const costPopulation = (successUnits, sessionRows, keep, runSkill = null) => {
  const inScope = successUnits.filter((u) => keep(u.row))
  const since = inScope.filter((u) => u.row.date >= RECEIPTS_SINCE)
  const sessions = relevantSessions(sessionRows, new Map(successUnits.map((u) => [u.rowId, u])), keep, runSkill)
  const eligible = sessions.filter((s) => s.verdict === 'eligible')
  const byRow = sessionsByRow(sessions, runSkill)
  const usdComplete = completeFor(byRow, hasUsd)
  // cost.coverage's units: hit = this skill's sessions on the row are all reported, none cross-skill.
  const coverageUnits = since.map((u) => ({ row: u.row, hit: u.hit === null ? null : usdComplete(u), corrected: u.corrected }))
  const settled = coverageUnits.filter((u) => u.hit !== null)
  // Active time has its own coverage: a run is covered when all its sessions of this skill report time.
  const activeComplete = completeFor(byRow, hasActive)
  const settledSince = since.filter((u) => u.hit !== null)
  return {
    since, coverageUnits,
    coverage: { k: settled.filter((u) => u.hit).length, n: settled.length },
    activeCoverage: { k: settledSince.filter(activeComplete).length, n: settledSince.length },
    usd: totalsOf(counted(eligible, usdComplete, hasUsd), (s) => s.facts.costUsd),
    tokens: totalsOf(counted(eligible, completeFor(byRow, hasTokens), hasTokens), (s) => sessionTokens(s.facts)),
    active: totalsOf(counted(eligible, completeFor(byRow, hasActive), hasActive), (s) => s.facts.activeMs),
    beforeReceipts: inScope.length - since.length,
    pendingRuns: since.length - settled.length,
    sessionsLeftOut: { pending: countBy(sessions, 'pending'), beforeReceipts: countBy(sessions, 'beforeReceipts'), otherSkill: countBy(sessions, 'otherSkill') },
    sharedCrossSkill: crossSkillOf(sessions, keep),
  }
}

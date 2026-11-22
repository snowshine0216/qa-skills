// The sessions behind a function's Spend and AI active time (SPEC-unit-details §2.4). Pure: the
// same members as cost.total:<function> (metrics/totals.mjs), each with its stamped runs, the Jira
// keys its run folders name, its model, cost (reported, or priced per D1: costSource) and active time, or why one is missing, in
// words. Sessions shared with another function are listed apart: no function counts them. A session
// its run-cost rows split (metrics/sessionSplit.mjs) is a member with `counted`: the part the Spend
// counts, its runs' AI time and the rest of session it leaves out. A session whose run-cost parts did
// not reconcile (readRunCost notes.unreconciled) is counted whole and marked `unreconciled`.
import { rowPredicate } from '../metrics/filters.mjs'
import { runSkillsOf } from '../metrics/functions.mjs'
import { hasSessionUsd } from '../metrics/sessionSpend.mjs'
import { runCostBySession, runRowsOf } from '../metrics/sessionSplit.mjs'
import { spendMembership } from '../metrics/totals.mjs'

const NOT_YET = 'no cost record yet: Claude Code writes it when the session ends; the next collect after that reads it'
const SKIP_WORDS = Object.freeze({
  NO_LOG: 'session log not found (deleted, or on another machine)',
  NO_READER: 'no reader for this runtime',
  UNKNOWN_MODEL_COST: 'tokens only: the runtime has no price for one of its models',
  COST_NOT_MONOTONIC: 'cost went down between readings: the log was rewritten, so it is not used',
  TOKENS_NOT_MONOTONIC: 'tokens went down between readings: the log was rewritten, so it is not used',
  TIME_FIELD_MISSING: 'the runtime did not report API and tool time',
  TIME_NOT_REPORTED: 'the runtime does not report active time',
})
const KEY = /^[A-Z][A-Z0-9_]*-\d+/

// NO_USAGE reads differently per runtime: a Claude session writes its cost record on exit.
export const skipWords = (code, runtime) => {
  if (!code) return null
  if (code === 'NO_USAGE') return runtime === 'claude' ? NOT_YET : 'no usage record in the session log'
  return Object.hasOwn(SKIP_WORDS, code) ? SKIP_WORDS[code] : code
}

const keysOf = (runs) => [...new Set(runs.map((dir) => KEY.exec(dir.split('/')[1] ?? '')?.[0]).filter(Boolean))].sort()
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

const view = (s) => {
  const f = s.facts
  const runs = (f.runs ?? []).map((r) => r.runDir).filter(Boolean)
  const costUsd = hasSessionUsd(f) ? num(f.costUsd) : null
  const activeMs = num(f.activeMs)
  return {
    rowId: s.id, runtime: f.runtime ?? null, sessionId: f.sessionId ?? null, startedAt: f.firstStartedAt ?? null, endedAt: f.lastEndedAt ?? null,
    skills: [...new Set((f.runs ?? []).map((r) => r.skill).filter(Boolean))].sort(), runs, keys: keysOf(runs),
    model: f.primaryModel ?? null, costUsd, costSource: costUsd === null ? null : f.costSource ?? 'reported', activeMs,
    costNote: costUsd === null ? skipWords(f.costSkipReason ?? 'NO_USAGE', f.runtime) : null,
    timeNote: activeMs === null ? skipWords(f.timeSkipReason ?? f.costSkipReason ?? 'NO_USAGE', f.runtime) : null,
    // A priced session: its rate table date, and the report covering only the last process it replaced.
    ...(costUsd !== null && f.costSource === 'priced' ? { rateAsOf: f.rateAsOf ?? null } : {}),
    ...(costUsd !== null && num(f.reportedPartialUsd) !== null ? { reportedPartialUsd: f.reportedPartialUsd } : {}),
  }
}

const newestFirst = (a, b) => String(b.startedAt ?? '').localeCompare(String(a.startedAt ?? '')) || String(a.sessionId).localeCompare(String(b.sessionId))

// fn: a FUNCTIONS entry; options: { filter } → { members, shared }, each newest first.
const splitView = ({ row, split }) => ({ ...view(row), counted: { costUsd: split.costUsd, activeMs: split.activeMs, outsideUsd: split.outsideUsd } })

const isUnreconciled = (bySession, row) => runRowsOf(bySession, row)[0]?.facts.session?.reconciled === false
const marked = (bySession) => (row) => (isUnreconciled(bySession, row) ? { ...view(row), unreconciled: true } : view(row))

export const costSessions = (fn, rows, { filter }) => {
  const { members, shared, split } = spendMembership(rows, rowPredicate(filter), runSkillsOf(fn))
  const wholeView = marked(runCostBySession(rows))
  return { members: [...members.map(wholeView), ...split.map(splitView)].sort(newestFirst), shared: shared.map(wholeView).sort(newestFirst) }
}

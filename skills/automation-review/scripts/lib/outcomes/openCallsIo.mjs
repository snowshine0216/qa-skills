// loadOpenCalls (SPEC-outcomes "Open calls"): the I/O edge that collects the open calls a run
// checks for passes. Reads, never writes:
//   - this profile's earlier runs at most 30 days old (review-summary.json, validated; each call's
//     case file for its spec, saved helpers, test-repo commit and Library version — missing or
//     invalid case file → those facts null);
//   - outcomes.jsonl (a call it already settles is not open);
//   - the scorecard ledger and corrections.jsonl, read-only (grokLedger.mjs). Missing, unreadable
//     or locked → this skill's calls only, note GROK_OPEN_CALLS_UNAVAILABLE.
// Never throws for a data problem: a bad earlier run is skipped with a warning.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isResolved, isValidTcId, parseRunId, slug, validateCase, validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { daysBetween } from '../rules/dates.mjs'
import { earlierRuns, specPathsOf } from '../runstate/historyAssemble.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { readOutcomes } from './events.mjs'
import { GROK_UNAVAILABLE, readGrokLedger } from './grokLedger.mjs'
import { OPEN_CALL_CLASSES, OPEN_CALL_MAX_DAYS, openCallsFrom } from './openCalls.mjs'

const valueOf = (field) => (isResolved(field) ? field.value : null)

const readJson = async (path) => {
  try {
    return { value: JSON.parse(await readFile(path, 'utf8')) }
  } catch (error) {
    return error.code === 'ENOENT' ? { missing: true } : { error: error.message }
  }
}

const caseFacts = (kase) => {
  if (!kase || !validateCase(kase).ok) return { spec: null, paths: null, commit: null, libraryVersion: null }
  return { spec: valueOf(kase.spec), paths: specPathsOf(kase), commit: valueOf(kase.testRepo?.commit), libraryVersion: valueOf(kase.server?.libraryVersion) }
}

const callOf = (run, entry, kase) => ({
  origin: 'areview', id: entry.caseId, runId: run.runId, caseKey: entry.caseKey, job: entry.job, tcId: entry.tcId, reviewDate: run.reviewDate,
  class: entry.class, build: Number.isInteger(entry.build) ? entry.build : entry.build?.number ?? null, ...caseFacts(kase),
})

const isCandidate = (entry) => OPEN_CALL_CLASSES.includes(entry.class) && isValidTcId(entry.tcId)

const readRunCalls = async (dir, run, warnings) => {
  const summary = await readJson(join(dir, 'review-summary.json'))
  if (summary.missing) return [] // never rendered: no calls
  const check = summary.error ? { ok: false, errors: [summary.error] } : validateRunSummary(summary.value)
  if (!check.ok) { warnings.push(`open calls: skipped ${run.runId}: review-summary.json invalid (${check.errors[0]})`); return [] }
  const entries = summary.value.cases.filter(isCandidate)
  const kases = await Promise.all(entries.map((e) => readJson(join(dir, 'cases', `${slug(e.caseId)}.json`))))
  return entries.map((e, i) => callOf(run, e, kases[i].value ?? null))
}

const areviewCalls = async (dataRoot, profile, runId, asOf, warnings) => {
  const profileDir = join(dataRoot, 'output', 'automation-review', profile.id)
  const runs = earlierRuns(await listNames(profileDir), profile.id, runId).filter((r) => daysBetween(r.reviewDate, asOf) <= OPEN_CALL_MAX_DAYS)
  const perRun = await Promise.all(runs.map((r) => readRunCalls(join(profileDir, r.folder), r, warnings)))
  return perRun.flat()
}

const sinceOf = (asOf) => new Date(Date.parse(`${asOf}T00:00:00Z`) - OPEN_CALL_MAX_DAYS * 86_400_000).toISOString().slice(0, 10)

/**
 * @param {{ dataRoot, profile: { id }, runId }} input
 * @returns {Promise<{ calls, grok: { available, reason, calls }, notes: string[], warnings: string[] }>}
 */
export const loadOpenCalls = async ({ dataRoot, profile, runId }) => {
  const warnings = []
  const asOf = parseRunId(runId).reviewDate
  const mine = await areviewCalls(dataRoot, profile, runId, asOf, warnings)
  const ledger = readGrokLedger(dataRoot, { since: sinceOf(asOf) })
  const outcomes = await readOutcomes(dataRoot)
  if (!outcomes.ok) warnings.push(`open calls: outcomes.jsonl invalid (${outcomes.errors[0]}); settlement by outcomes not applied`)
  const calls = openCallsFrom({ areview: mine, grok: ledger.calls, outcomes: outcomes.ok ? outcomes.outcomes : [], corrections: ledger.corrections, asOf })
  return {
    calls,
    grok: { available: ledger.ok, reason: ledger.ok ? null : ledger.reason, calls: calls.filter((c) => c.origin === 'grok').length },
    notes: ledger.ok ? [] : [GROK_UNAVAILABLE],
    warnings,
  }
}

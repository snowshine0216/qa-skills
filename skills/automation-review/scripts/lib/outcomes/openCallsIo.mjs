// loadOpenCalls (SPEC-outcomes "Open calls"): the I/O edge that collects the open calls a run
// checks for passes. Reads, never writes:
//   - this profile's earlier runs at most 30 days old (review-summary.json, validated; each call's
//     case file for its spec, saved helpers, test-repo commit and Library version — missing or
//     invalid case file → those facts null; a read error other than ENOENT is also a warning);
//     at most READ_LIMIT files are read at once;
//   - outcomes.jsonl (a call it already settles is not open; a call it suspends is listed apart as
//     `suspended`, owner 2026-11-19);
//   - the scorecard ledger and corrections.jsonl, read-only (grokLedger.mjs). Missing, unreadable
//     or locked → this skill's calls only, note GROK_OPEN_CALLS_UNAVAILABLE.
// Never throws for a data problem: a bad earlier run is skipped with a warning.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isResolved, isValidTcId, parseRunId, slug, validateCase, validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { mapLimit } from '../adapters/wdio-jenkins/mapLimit.mjs'
import { daysBetween } from '../rules/dates.mjs'
import { earlierRuns, specPathsOf } from '../runstate/historyAssemble.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { readOutcomes } from './events.mjs'
import { GROK_UNAVAILABLE, readGrokLedger } from './grokLedger.mjs'
import { OPEN_CALL_CLASSES, OPEN_CALL_MAX_DAYS, openCallsFrom, suspendedCallsFrom } from './openCalls.mjs'

const valueOf = (field) => (isResolved(field) ? field.value : null)

// Bounded reads (Checkpoint D 13): at most READ_LIMIT files in flight across every run.
export const READ_LIMIT = 8

const defaultReadText = (path) => readFile(path, 'utf8')

const readJsonWith = (readText) => async (path) => {
  try {
    return { value: JSON.parse(await readText(path)) }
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

const runEntries = async (readJson, dir, run, warnings) => {
  const summary = await readJson(join(dir, 'review-summary.json'))
  if (summary.missing) return [] // never rendered: no calls
  const check = summary.error ? { ok: false, errors: [summary.error] } : validateRunSummary(summary.value)
  if (!check.ok) { warnings.push(`open calls: skipped ${run.runId}: review-summary.json invalid (${check.errors[0]})`); return [] }
  return summary.value.cases.filter(isCandidate).map((entry) => ({ run, dir, entry }))
}

const callFrom = (readJson, warnings) => async ({ run, dir, entry }) => {
  const kase = await readJson(join(dir, 'cases', `${slug(entry.caseId)}.json`))
  if (kase.error) warnings.push(`open calls: case file of ${entry.caseId} unreadable (${kase.error}); its facts are unknown`)
  return callOf(run, entry, kase.value ?? null)
}

const areviewCalls = async ({ dataRoot, profile, runId, asOf, readJson, warnings }) => {
  const profileDir = join(dataRoot, 'output', 'automation-review', profile.id)
  const runs = earlierRuns(await listNames(profileDir), profile.id, runId).filter((r) => daysBetween(r.reviewDate, asOf) <= OPEN_CALL_MAX_DAYS)
  const entries = (await mapLimit(runs, READ_LIMIT, (r) => runEntries(readJson, join(profileDir, r.folder), r, warnings))).flat()
  return mapLimit(entries, READ_LIMIT, callFrom(readJson, warnings))
}

const sinceOf = (asOf) => new Date(Date.parse(`${asOf}T00:00:00Z`) - OPEN_CALL_MAX_DAYS * 86_400_000).toISOString().slice(0, 10)

/**
 * @param {{ dataRoot, profile: { id }, runId, io?: { readText? } }} input (io: the file-read boundary, for tests)
 * @returns {Promise<{ calls, suspended, grok: { available, reason, calls }, notes: string[], warnings: string[] }>}
 */
export const loadOpenCalls = async ({ dataRoot, profile, runId, io = {} }) => {
  const warnings = []
  const asOf = parseRunId(runId).reviewDate
  const readJson = readJsonWith(io.readText ?? defaultReadText)
  const mine = await areviewCalls({ dataRoot, profile, runId, asOf, readJson, warnings })
  const ledger = readGrokLedger(dataRoot, { since: sinceOf(asOf) })
  const outcomes = await readOutcomes(dataRoot)
  if (!outcomes.ok) warnings.push(`open calls: outcomes.jsonl invalid (${outcomes.errors[0]}); settlement by outcomes not applied`)
  const input = { areview: mine, grok: ledger.calls, outcomes: outcomes.ok ? outcomes.outcomes : [], corrections: ledger.corrections, asOf }
  const calls = openCallsFrom(input)
  return {
    calls,
    suspended: suspendedCallsFrom(input),
    grok: { available: ledger.ok, reason: ledger.ok ? null : ledger.reason, calls: calls.filter((c) => c.origin === 'grok').length },
    notes: ledger.ok ? [] : [GROK_UNAVAILABLE],
    warnings,
  }
}

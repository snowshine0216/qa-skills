// buildHistory (SPEC-review-run "History"): the I/O edge that reads earlier run folders of
// the profile (review-summary.json, case files, the final hand/*.json records: kind HandResult,
// never while that run is awaiting-hand), the registry's outcomes.jsonl
// (hand-verdict events feed R-HAND; every valid Outcome feeds historyFor: clearance per call,
// open calls, the owner decision — T16), and git log for spec changes; the assembly is pure
// (historyAssemble, outcomes/history). An earlier run whose summary or case files fail the
// contract is skipped with a warning; so is an outcomes.jsonl line that fails validateOutcome.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseRunId, slug, validateCase, validateOutcome, validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { isSafeRepoPath } from '../io/gitIo.mjs'
import { historyFor } from '../outcomes/history.mjs'
import { listNames } from './runFolder.mjs'
import { listEarlierRuns } from './historyRuns.mjs'
import { keepSources } from './historySources.mjs'
import { assembleEntries, callOf, callsByKey, handFromOutcome, specQueries } from './historyAssemble.mjs'
import { handFromFile } from '../../../../../lib/qa-review/handResult.mjs'
import { outcomesPath } from '../../../../../lib/qa-review/dataRoot.mjs'

const SHA = /^[0-9a-f]{7,40}$/i
// hand/manifest.json is the hand-check spawn manifest, not a hand result (T17); so are the retry
// and batch manifests (hand/manifest-retry.json, hand/manifest-batch-<n>[-retry].json; 2026-11-22).
const HAND_MANIFEST_NAME = /^manifest(-batch-\d+)?(-retry)?\.json$/

const defaultReadText = (path) =>
  readFile(path, 'utf8').catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))

const parseJson = (text) => {
  try { return { value: JSON.parse(text) } } catch (error) { return { error: error.message } }
}

const readCaseFiles = async (read, dir, entries) => {
  const out = []
  for (const entry of entries) {
    const text = await read(join(dir, 'cases', `${slug(entry.caseId)}.json`))
    if (text === null) { out.push({ entry, kase: null }); continue }
    const parsed = parseJson(text)
    const check = parsed.error ? { ok: false, errors: [parsed.error] } : validateCase(parsed.value)
    if (!check.ok) return { error: `case file of ${entry.caseId} invalid (${check.errors[0]})` }
    out.push({ entry, kase: parsed.value })
  }
  return { pairs: out }
}

// A run still at awaiting-hand holds the agent's own outputs, not final records: skipped.
const isAwaitingHand = async (io, dir) => {
  const parsed = parseJson((await io.readText(join(dir, 'run.json'))) ?? '')
  return parsed.value?.state === 'awaiting-hand'
}

const readHandFiles = async (io, dir, runId, warnings) => {
  if (await isAwaitingHand(io, dir)) return []
  const names = (await io.listNames(join(dir, 'hand'))).filter((n) => n.endsWith('.json') && !HAND_MANIFEST_NAME.test(n)).sort()
  const found = []
  for (const name of names) {
    const parsed = parseJson((await io.readText(join(dir, 'hand', name))) ?? '')
    const out = parsed.error ? { error: 'not JSON' } : handFromFile(runId, parsed.value)
    if (out.error) warnings.push(`history: hand result ${runId}/hand/${name} skipped: ${out.error}`)
    else found.push(out)
  }
  return found
}

// A legacy slice keeps only the hand results of the calls it kept (a result with no caseId stays).
const handOf = (run, kept, hand) => {
  if (run.sources === null) return hand
  const ids = new Set(kept.map((p) => p.entry.caseId))
  return hand.filter((h) => !h.caseId || ids.has(h.caseId))
}

const readRun = async (io, run, keys, warnings) => {
  const dir = run.dir
  const text = await io.readText(join(dir, 'review-summary.json'))
  if (text === null) return null // never rendered: no calls
  const parsed = parseJson(text)
  const check = parsed.error ? { ok: false, errors: [parsed.error] } : validateRunSummary(parsed.value)
  if (!check.ok) { warnings.push(`history: skipped ${run.runId}: review-summary.json invalid (${check.errors[0]})`); return null }
  const wanted = parsed.value.cases.filter((e) => keys.has(e.caseKey))
  const files = await readCaseFiles(io.readText, dir, wanted)
  if (files.error) { warnings.push(`history: skipped ${run.runId}: ${files.error}`); return null }
  const kept = keepSources(run.sources, files.pairs)
  return { ...run, calls: kept.map((p) => callOf(run, p.entry, p.kase)), hand: handOf(run, kept, await readHandFiles(io, dir, run.runId, warnings)) }
}

const outcomeLine = (line, n, warnings) => {
  const parsed = parseJson(line)
  if (parsed.error) { warnings.push(`history: outcomes.jsonl line ${n} skipped: not JSON`); return {} }
  const out = handFromOutcome(parsed.value)
  if (out.error) { warnings.push(`history: outcomes.jsonl line ${n} skipped: ${out.error}`); return {} }
  const check = validateOutcome(parsed.value)
  if (!check.ok && out.skip) warnings.push(`history: outcomes.jsonl line ${n} skipped: ${check.errors[0]}`)
  return {
    hand: out.skip ? null : { caseKey: out.caseKey, hand: { ...out.hand, settles: out.settles } },
    event: check.ok ? parsed.value : null,
  }
}

const readOutcomes = async (io, dataRoot, warnings) => {
  const text = await io.readText(outcomesPath(dataRoot))
  if (text === null) return { hands: [], events: [] }
  const lines = text.split('\n').map((line, i) => ({ line, n: i + 1 })).filter((l) => l.line.trim() !== '')
  const read = lines.map((l) => outcomeLine(l.line, l.n, warnings))
  return { hands: read.map((r) => r.hand).filter(Boolean), events: read.map((r) => r.event).filter(Boolean) }
}

// One git log per distinct (from, to, paths); null when git, a commit or the log is missing.
const answerQueries = async (git, queries) => {
  const answers = new Map()
  for (const q of queries) {
    if (typeof git?.logPaths !== 'function' || !SHA.test(q.from) || !SHA.test(q.to) || !q.paths.every(isSafeRepoPath)) { answers.set(q.key, null); continue }
    if (q.from === q.to) { answers.set(q.key, []); continue }
    answers.set(q.key, await git.logPaths(q.from, q.to, q.paths).catch(() => null))
  }
  return answers
}

const groupHands = (records) =>
  records.reduce((m, r) => new Map([...m, [r.caseKey, [...(m.get(r.caseKey) ?? []), r.hand]]]), new Map())

/**
 * @param {{ cases, dataRoot, profile: { id }, runId, io: { git?, readText?, listNames? }, owner?, windowDays? }} input
 *   windowDays: also keep every call reviewed within that many days (the pack's duplicateWindowDays; default 0)
 * @returns {Promise<{ entries, runsRead: string[], warnings: string[] }>}
 */
export const buildHistory = async ({ cases, dataRoot, profile, runId, io = {}, owner = [], windowDays = 0 }) => {
  const fsIo = { readText: io.readText ?? defaultReadText, listNames: io.listNames ?? listNames }
  const warnings = []
  const keys = new Set(cases.map((c) => c.caseKey))
  const runs = []
  for (const run of await listEarlierRuns({ dataRoot, profile, runId, list: fsIo.listNames })) {
    const read = await readRun(fsIo, run, keys, warnings)
    if (read) runs.push(read)
  }
  const outcomes = await readOutcomes(fsIo, dataRoot, warnings)
  const asOf = parseRunId(runId)?.reviewDate ?? null
  const calls = callsByKey(runs, { asOf, windowDays })
  const answers = await answerQueries(io.git ?? null, specQueries(cases, calls))
  const hands = groupHands([...runs.flatMap((r) => r.hand), ...outcomes.hands].filter((r) => keys.has(r.caseKey)))
  const views = Object.fromEntries([...keys].map((key) => [key, historyFor(key, { runs, outcomes: outcomes.events, asOf })]))
  return { entries: assembleEntries({ cases, calls, hands, owner, answers, views }), runsRead: runs.map((r) => r.runId), warnings }
}

const specStat = (entries) => ({
  empty: entries.filter((e) => Array.isArray(e.specChangedSince) && e.specChangedSince.length === 0).length,
  changed: entries.filter((e) => Array.isArray(e.specChangedSince) && e.specChangedSince.length > 0).length,
  unknown: entries.filter((e) => e.specChangedSince === null).length,
})

/** history.json: per caseKey summary for traceability, plus counts. Pure. */
export const historyRecord = (runId, history) => {
  const entries = Object.values(history.entries)
  return {
    apiVersion: 'automation-review/v1', kind: 'History', runId, runsRead: history.runsRead, warnings: history.warnings,
    stats: {
      caseKeys: entries.length,
      withCalls: entries.filter((e) => e.calls.length > 0).length,
      withHand: entries.filter((e) => e.hand.length > 0).length,
      specChanged: specStat(entries),
    },
    cases: history.entries,
  }
}

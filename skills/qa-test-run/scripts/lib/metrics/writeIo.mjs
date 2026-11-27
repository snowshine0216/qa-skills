// The I/O edge of the test_run record (SPEC-plan-run-metrics M3): gather the run's files and sessions,
// build the record (record.mjs), validate it and write it with lib/task-metrics writeTaskMetrics (atomic,
// the previous file kept in metrics/versions/). Never throws: every problem is a { warning }.
// The record is written only at finish or pause (the run state in test-results.md).
//   sessions: the run's own stamps (receipts/session-*.json, skill qa-test-run) in time order; a Claude
//   session's transcript usage is clipped to its stamp window (lib/task-metrics stampedSessionsIo.mjs). Other
//   runtimes, or no transcript, give usage null, which makes the record cost unavailable.
//   activity: the ts of every trace.jsonl record plus the `at` of every qa-test-run effort entry; one outside
//   every stamp window makes the record cost unavailable (record.mjs, lib/task-metrics unstamped.mjs).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readRun } from '../../../../../lib/qa-plans/readRun.mjs'
import { readTraceFile } from '../../../../../lib/run-trace/reportIo.mjs'
import { effortOf } from '../../../../../lib/task-metrics/effort.mjs'
import { readEffort } from '../../../../../lib/task-metrics/effortIo.mjs'
import { harnessVersionOf } from '../../../../../lib/task-metrics/harnessVersion.mjs'
import { stampedSessionsOf } from '../../../../../lib/task-metrics/stampedSessionsIo.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { writeTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'
import { buildTestRunRecord } from './record.mjs'
import { gateWallSecondsOf } from './gateClock.mjs'
import { runFactsOf } from './resultsCounts.mjs'

const SKILL = 'qa-test-run'
const VERDICT_STATES = Object.freeze(['finished', 'paused'])
const EVIDENCE = Object.freeze(['test-results.md', 'trace.jsonl', 'metrics/human-effort.jsonl', 'receipts/'])

const readTextOr = (path, fallback) => (existsSync(path) ? readFileSync(path, 'utf8') : fallback)

const factsOf = async (runDir) => {
  try {
    return runFactsOf(await readRun(runDir))
  } catch {
    return null
  }
}

const traceRecordsOf = (runDir) => (existsSync(join(runDir, 'trace.jsonl')) ? readTraceFile(runDir).records : null)

const effortFor = (runDir) => {
  const { entries, errors } = readEffort(runDir)
  const own = entries.filter((e) => e.skill === SKILL)
  return { effort: effortOf(own), errors, effortActivity: own.map((e) => e.at) }
}

const traceActivityOf = (records) => (records ?? []).map((r) => r?.ts)

/** → { record, state, effortErrors } for the run, or { state } when the run is not finished or paused. */
export const gatherTestRun = async ({ runDir, jiraKey, runId, now, projectsDir, skillMdPath }) => {
  const facts = await factsOf(runDir)
  const state = facts?.state ?? null
  if (!VERDICT_STATES.includes(state)) return { state }
  const nowIso = now.toISOString()
  const { effort, errors, effortActivity } = effortFor(runDir)
  const traceRecords = traceRecordsOf(runDir)
  const record = buildTestRunRecord({
    runId, jiraKey, recordedAt: nowIso, facts, effort,
    harnessVersion: harnessVersionOf(readTextOr(skillMdPath, '')),
    sessions: stampedSessionsOf({ runDir, skill: SKILL, nowIso, projectsDir }),
    gateWallSeconds: traceRecords ? gateWallSecondsOf(traceRecords) : null,
    activity: [...traceActivityOf(traceRecords), ...effortActivity],
    evidence: EVIDENCE.filter((rel) => existsSync(join(runDir, rel))),
  })
  return { state, record, effortErrors: errors }
}

const messageOf = (err) => (err instanceof Error ? err.message : String(err))

const effortWarnings = (errors) => (errors.length ? [`effort log lines skipped: ${errors.join('; ')}`] : [])

/**
 * → { written, warnings } | { dryRun: true, record, warnings } | { warning }. Never throws.
 * opts: { runDir, jiraKey, runId, dryRun, now: Date, projectsDir, skillMdPath }.
 */
export const writeTestRunMetrics = async (opts) => {
  try {
    const { state, record, effortErrors } = await gatherTestRun(opts)
    if (!record) return { warning: `run state ${state ?? 'unknown'} is not finished or paused; no record written` }
    const errors = validateTaskMetrics(record, { runDir: opts.runDir })
    if (errors.length) return { warning: `test_run record is invalid; no record written: ${errors.join('; ')}` }
    const warnings = effortWarnings(effortErrors)
    if (opts.dryRun) return { dryRun: true, record, warnings }
    return { written: writeTaskMetrics(opts.runDir, record, { now: opts.now }).path, warnings }
  } catch (err) {
    return { warning: `test_run record not written: ${messageOf(err)}` }
  }
}

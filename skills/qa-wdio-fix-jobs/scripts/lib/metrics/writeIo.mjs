// The I/O edge of the wdio_fix_run records (SPEC-fixjobs-metrics): gather the direct run folder's files and
// sessions, build one record per round (record.mjs), validate each and write it with lib/task-metrics
// writeTaskMetrics into <run-dir>/metrics/ (one file per task_id, the previous file kept in metrics/versions/).
// Synchronous and never throws: every problem is a warning, and an invalid record is a warning, not a write.
//   plan: work/fix_plan.json (the current approval only); priorApprovals: the plan_digest/approved_at of the
//   folder's existing wdio_fix_run records (priorApprovals.mjs), so an earlier round is never lost.
//   sessions: the folder's own stamps (receipts/session-*.json, skill qa-wdio-fix-jobs) in time order; a Claude
//   session's transcript usage is clipped to its stamp window. Codex, or no transcript, gives usage null.
//   prEvents: events/*pr-link*.json, read without following links and capped at 64 KB (as record-pr reads them).
// An approved-draft --case folder writes nothing: automation-review's script_fix records cover it.
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { readPrior } from '../../../../../lib/run-receipt/stamp.mjs'
import { readTraceFile } from '../../../../../lib/run-trace/reportIo.mjs'
import { clipSessionUsage, sessionWindowOf, sessionsInOrder } from '../../../../../lib/task-metrics/clipUsage.mjs'
import { readEffort } from '../../../../../lib/task-metrics/effortIo.mjs'
import { ownSessionsOf, readSessionUsage } from '../../../../../lib/task-metrics/ownCostIo.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { readTaskMetrics, writeTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'
import { isCaseFolder } from './caseFolder.mjs'
import { priorApprovalsOf } from './priorApprovals.mjs'
import { SKILL, buildWdioFixRecords } from './record.mjs'

const PLAN = 'work/fix_plan.json'
const EVIDENCE = Object.freeze([PLAN, 'trace.jsonl', 'events/', 'metrics/human-effort.jsonl', 'receipts/'])
export const CASE_SKIP = '--case folder: automation-review script_fix records cover it; no wdio_fix_run record written'

/** SKILL.md text → its frontmatter `version:`, or 'unknown'. */
export const harnessVersionOf = (skillMd) => {
  const front = /^---\n([\s\S]*?)\n---/.exec(String(skillMd))?.[1] ?? ''
  return /^version:\s*(\S+)\s*$/m.exec(front)?.[1] ?? 'unknown'
}

const readTextOr = (path, fallback) => (existsSync(path) ? readFileSync(path, 'utf8') : fallback)

/** <run-dir>/work/fix_plan.json parsed, or null when missing or not JSON. */
export const readPlan = (runDir) => {
  try {
    return JSON.parse(readFileSync(join(runDir, PLAN), 'utf8'))
  } catch {
    return null
  }
}

/** Is runDir an approved-draft --case folder (by its path or its plan's approval mode)? */
export const isCaseRunDir = (runDir) => isCaseFolder({ runDir, plan: readPlan(runDir) })

const prEventsOf = (runDir) => {
  const dir = join(runDir, 'events')
  if (!existsSync(dir) || !lstatSync(dir).isDirectory()) return []
  return readdirSync(dir).filter((name) => name.includes('pr-link') && name.endsWith('.json')).sort()
    .map((name) => readPrior(join(dir, name))).filter(Boolean)
}

const usageOf = ({ stamp, window, projectsDir }) => {
  if (stamp.runtime !== 'claude') return null
  const read = readSessionUsage({ sessionId: stamp.sessionId, projectsDir })
  return read.transcriptFound ? clipSessionUsage({ read, from: window.startedAt, to: window.endedAt }) : null
}

const sessionsOf = ({ runDir, nowIso, projectsDir }) => sessionsInOrder(ownSessionsOf(runDir, { skill: SKILL }))
  .map((stamp) => {
    const window = sessionWindowOf(stamp, nowIso)
    return { sessionId: stamp.sessionId, runtime: stamp.runtime, ...window, usage: usageOf({ stamp, window, projectsDir }) }
  })

const effortWarnings = (errors) => (errors.length ? [`effort log lines skipped: ${errors.join('; ')}`] : [])

/** → { records, warnings }: the folder's built records, [] for a --case folder. */
export const gatherWdioFix = ({ runDir, now, projectsDir, skillMdPath }) => {
  const folder = basename(runDir)
  const nowIso = now.toISOString()
  const { entries, errors } = readEffort(runDir)
  const records = buildWdioFixRecords({
    folder, runDir, plan: readPlan(runDir), priorApprovals: priorApprovalsOf({ reads: readTaskMetrics(runDir), folder }),
    sessions: sessionsOf({ runDir, nowIso, projectsDir }), traceRecords: readTraceFile(runDir).records, prEvents: prEventsOf(runDir),
    effort: entries.filter((e) => e.skill === SKILL), harnessVersion: harnessVersionOf(readTextOr(skillMdPath, '')),
    recordedAt: nowIso, evidence: EVIDENCE.filter((rel) => existsSync(join(runDir, rel))),
  })
  return { records, warnings: effortWarnings(errors) }
}

const messageOf = (err) => (err instanceof Error ? err.message : String(err))

const writeOne = (runDir, now) => (acc, record) => {
  const errors = validateTaskMetrics(record, { runDir })
  if (errors.length) return { ...acc, warnings: [...acc.warnings, `${record.task_id} is invalid; not written: ${errors.join('; ')}`] }
  try {
    return { ...acc, written: [...acc.written, writeTaskMetrics(runDir, record, { now }).path] }
  } catch (err) {
    return { ...acc, warnings: [...acc.warnings, `${record.task_id} not written: ${messageOf(err)}`] }
  }
}

const nothingObserved = (warnings) => [...warnings, 'no round observed in this folder; nothing written']

/**
 * → { skipped } | { dryRun: true, records, warnings } | { written: [paths], warnings }. Never throws.
 * opts: { runDir, dryRun, now: Date, projectsDir, skillMdPath }.
 */
export const writeWdioFixMetrics = (opts) => {
  try {
    if (isCaseRunDir(opts.runDir)) return { skipped: CASE_SKIP }
    const { records, warnings } = gatherWdioFix(opts)
    if (opts.dryRun) return { dryRun: true, records, warnings }
    if (records.length === 0) return { written: [], warnings: nothingObserved(warnings) }
    return records.reduce(writeOne(opts.runDir, opts.now), { written: [], warnings })
  } catch (err) {
    const warning = `wdio_fix_run records not ${opts.dryRun ? 'built' : 'written'}: ${messageOf(err)}`
    return opts.dryRun ? { dryRun: true, records: [], warnings: [warning] } : { written: [], warnings: [warning] }
  }
}

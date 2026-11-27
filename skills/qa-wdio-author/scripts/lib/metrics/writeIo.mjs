// The I/O edge of the wdio_author_run record (SPEC-author-metrics "When"): gather the run folder, build the
// record (record.mjs), validate it and write it with lib/task-metrics writeTaskMetrics (atomic, the previous
// file kept in metrics/versions/). Never throws: every problem is a { warning }.
//   sessions: the run's own stamps (receipts/session-*.json, skill qa-wdio-author) in time order; a Claude
//   session's transcript usage is clipped to its stamp window (lib/task-metrics clipUsage.mjs). Other
//   runtimes, or no transcript, give usage null, which makes the record cost unavailable.
//   effort: the qa-wdio-author entries of metrics/human-effort.jsonl (resume --human-minutes or the effort CLI).
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readTraceFile } from '../../../../../lib/run-trace/reportIo.mjs'
import { clipSessionUsage, sessionWindowOf, sessionsInOrder } from '../../../../../lib/task-metrics/clipUsage.mjs'
import { effortOf } from '../../../../../lib/task-metrics/effort.mjs'
import { readEffort } from '../../../../../lib/task-metrics/effortIo.mjs'
import { ownSessionsOf, readSessionUsage } from '../../../../../lib/task-metrics/ownCostIo.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { writeTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'
import { CI_TRIGGER_FILENAME } from '../ci/ciConstants.mjs'
import { authorFactsOf } from './facts.mjs'
import { buildAuthorRunRecord } from './record.mjs'

const SKILL = 'qa-wdio-author'
export const SKILL_MD = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'SKILL.md')
const EVIDENCE = Object.freeze(['run.json', 'task.json', 'trace.jsonl', CI_TRIGGER_FILENAME, 'metrics/human-effort.jsonl', 'receipts/'])

/** SKILL.md text → its frontmatter `version:`, or 'unknown'. */
export const harnessVersionOf = (skillMd) => {
  const front = /^---\n([\s\S]*?)\n---/.exec(String(skillMd))?.[1] ?? ''
  return /^version:\s*(\S+)\s*$/m.exec(front)?.[1] ?? 'unknown'
}

const readTextOr = (path, fallback) => (existsSync(path) ? readFileSync(path, 'utf8') : fallback)

const readJsonOrNull = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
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

const traceRecordsOf = (runDir) => (existsSync(join(runDir, 'trace.jsonl')) ? readTraceFile(runDir).records : null)

const effortFor = (runDir) => {
  const { entries, errors } = readEffort(runDir)
  return { effort: effortOf(entries.filter((e) => e.skill === SKILL)), errors }
}

/** → { record, effortErrors } for the run folder. */
export const gatherAuthorRun = ({ runDir, now, projectsDir, skillMdPath = SKILL_MD }) => {
  const nowIso = now.toISOString()
  const task = readJsonOrNull(join(runDir, 'task.json'))
  const run = readJsonOrNull(join(runDir, 'run.json'))
  const { effort, errors } = effortFor(runDir)
  const record = buildAuthorRunRecord({
    runId: run?.run_id ?? task?.run_id ?? basename(runDir), recordedAt: nowIso, effort,
    harnessVersion: harnessVersionOf(readTextOr(skillMdPath, '')),
    traceRecords: traceRecordsOf(runDir),
    facts: authorFactsOf({ task, run, ciTrigger: readJsonOrNull(join(runDir, CI_TRIGGER_FILENAME)) }),
    sessions: sessionsOf({ runDir, nowIso, projectsDir }),
    evidence: EVIDENCE.filter((rel) => existsSync(join(runDir, rel))),
  })
  return { record, effortErrors: errors }
}

const messageOf = (err) => (err instanceof Error ? err.message : String(err))

const effortWarnings = (errors) => (errors.length ? [`effort log lines skipped: ${errors.join('; ')}`] : [])

/**
 * → { written, warnings } | { dryRun: true, record, warnings } | { warning }. Never throws.
 * opts: { runDir, dryRun, now: Date, projectsDir, skillMdPath }.
 */
export const writeAuthorRunMetrics = async (opts) => {
  try {
    const { record, effortErrors } = gatherAuthorRun(opts)
    const errors = validateTaskMetrics(record, { runDir: opts.runDir })
    if (errors.length) return { warning: `wdio_author_run record is invalid; no record written: ${errors.join('; ')}` }
    const warnings = effortWarnings(effortErrors)
    if (opts.dryRun) return { dryRun: true, record, warnings }
    return { written: writeTaskMetrics(opts.runDir, record, { now: opts.now }).path, warnings }
  } catch (err) {
    return { warning: `wdio_author_run record not written: ${messageOf(err)}` }
  }
}

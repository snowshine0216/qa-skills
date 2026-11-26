// The I/O edge of the plan_round records (SPEC-plan-run-metrics M2): gather the feature folder's trace,
// sessions, machine time, effort and plan facts, build one record per closed owner-review round
// (record.mjs), validate each and write it with lib/task-metrics writeTaskMetrics into <feature-dir>/metrics/
// (one file per task_id, the previous file kept in metrics/versions/). Synchronous and never throws:
// every problem is a warning, and an invalid record is a warning instead of a write.
//   sessions: the folder's own stamps (receipts/session-*.json, skill qa-test-plan) in time order; a
//   Claude session's transcript usage is clipped to its stamp window (lib/task-metrics clipUsage.mjs).
//   Other runtimes, or no transcript, give usage null, which makes the record cost unavailable.
//   activity: every non-gate stage window's openedAt plus the machine inputs' timestamps; one inside a round
//   but outside every stamp makes that round's cost unavailable (record.mjs).
//   facts: today's plan counts on the last closed round only; earlier rounds keep their own record's
//   counts (roundFacts.mjs).
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { readTraceFile } from '../../../../../lib/run-trace/reportIo.mjs'
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { clipSessionUsage, sessionWindowOf, sessionsInOrder } from '../../../../../lib/task-metrics/clipUsage.mjs'
import { effortOf } from '../../../../../lib/task-metrics/effort.mjs'
import { readEffort } from '../../../../../lib/task-metrics/effortIo.mjs'
import { ownSessionsOf, readSessionUsage } from '../../../../../lib/task-metrics/ownCostIo.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { readTaskMetrics, writeTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'
import { featureKeyOf, machineByRound } from './formalTime.mjs'
import { readMachineInputs } from './machineIo.mjs'
import { planFactsOf } from './planFacts.mjs'
import { buildPlanRoundRecord } from './record.mjs'
import { existingRoundRecords, roundFactsOf } from './roundFacts.mjs'
import { planRounds } from './rounds.mjs'

const SKILL = 'qa-test-plan'
const EVIDENCE = Object.freeze(['trace.jsonl', 'test-plan.md', 'briefing.md', 'formal/runs.jsonl', 'formal/coverage.json', 'metrics/human-effort.jsonl', 'receipts/'])

/** SKILL.md text → its frontmatter `version:`, or 'unknown'. */
export const harnessVersionOf = (skillMd) => {
  const front = /^---\n([\s\S]*?)\n---/.exec(String(skillMd))?.[1] ?? ''
  return /^version:\s*(\S+)\s*$/m.exec(front)?.[1] ?? 'unknown'
}

const readTextOr = (path, fallback) => (existsSync(path) ? readFileSync(path, 'utf8') : fallback)

const usageOf = ({ stamp, window, projectsDir }) => {
  if (stamp.runtime !== 'claude') return null
  const read = readSessionUsage({ sessionId: stamp.sessionId, projectsDir })
  return read.transcriptFound ? clipSessionUsage({ read, from: window.startedAt, to: window.endedAt }) : null
}

const sessionsOf = ({ featureDir, nowIso, projectsDir }) => sessionsInOrder(ownSessionsOf(featureDir, { skill: SKILL }))
  .map((stamp) => {
    const window = sessionWindowOf(stamp, nowIso)
    return { sessionId: stamp.sessionId, runtime: stamp.runtime, ...window, usage: usageOf({ stamp, window, projectsDir }) }
  })

// The round's effort minutes, or null when the log has no entry for it.
const effortMinutesOf = (entries, n) => {
  const own = entries.filter((e) => e.skill === SKILL && e.round === `r${n}`)
  return own.length ? effortOf(own).minutes : null
}

// Trace evidence of agent work: the openedAt of every stage window but the owner-review gate.
const traceActivityOf = (records) => stepsFromTrace(records).filter((w) => w.name !== 'owner-review').map((w) => w.openedAt)

const effortWarnings = (errors) => (errors.length ? [`effort log lines skipped: ${errors.join('; ')}`] : [])

/** → { records, warnings }: one built record per selected closed round (round: n selects one). */
export const gatherPlanRounds = ({ featureDir, mainRoot, round, now, projectsDir, skillMdPath }) => {
  const traceRecords = readTraceFile(featureDir).records
  const rounds = planRounds(traceRecords)
  if (rounds.length === 0) return { records: [], warnings: ['no closed owner-review round; nothing written'] }
  const selected = round === undefined ? rounds : rounds.filter((r) => r.n === round)
  if (selected.length === 0) return { records: [], warnings: [`round ${round} is not a closed owner-review round; nothing written`] }
  const folder = basename(featureDir)
  const featureKey = featureKeyOf(folder)
  const nowIso = now.toISOString()
  const { activity: machineActivity, ...machineInputs } = readMachineInputs({ featureDir, mainRoot, featureKey })
  const machine = machineByRound({ rounds, ...machineInputs, featureKey })
  const { entries, errors } = readEffort(featureDir)
  const existing = existingRoundRecords(readTaskMetrics(featureDir), folder)
  const current = planFactsOf(featureDir)
  const shared = {
    folder, sessions: sessionsOf({ featureDir, nowIso, projectsDir }), recordedAt: nowIso,
    harnessVersion: harnessVersionOf(readTextOr(skillMdPath, '')),
    evidence: EVIDENCE.filter((rel) => existsSync(join(featureDir, rel))),
    activity: [...traceActivityOf(traceRecords), ...machineActivity],
  }
  const records = selected.map((r) => buildPlanRoundRecord({
    ...shared, round: r, machine: machine[r.n], effortMinutes: effortMinutesOf(entries, r.n),
    facts: roundFactsOf({ n: r.n, lastN: rounds.length, current, existing: existing[r.n] ?? null }),
  }))
  return { records, warnings: effortWarnings(errors) }
}

const messageOf = (err) => (err instanceof Error ? err.message : String(err))

const writeOne = (featureDir, now) => (acc, record) => {
  const errors = validateTaskMetrics(record, { runDir: featureDir })
  if (errors.length) return { ...acc, warnings: [...acc.warnings, `${record.task_id} is invalid; not written: ${errors.join('; ')}`] }
  try {
    return { ...acc, written: [...acc.written, writeTaskMetrics(featureDir, record, { now }).path] }
  } catch (err) {
    return { ...acc, warnings: [...acc.warnings, `${record.task_id} not written: ${messageOf(err)}`] }
  }
}

/**
 * → { written: [paths], warnings } | { dryRun: true, records, warnings }. Never throws.
 * opts: { featureDir, mainRoot, round?: n, dryRun, now: Date, projectsDir, skillMdPath }.
 */
export const writePlanRoundMetrics = (opts) => {
  try {
    const { records, warnings } = gatherPlanRounds(opts)
    if (opts.dryRun) return { dryRun: true, records, warnings }
    return records.reduce(writeOne(opts.featureDir, opts.now), { written: [], warnings })
  } catch (err) {
    return opts.dryRun ? { dryRun: true, records: [], warnings: [`plan_round records not built: ${messageOf(err)}`] } : { written: [], warnings: [`plan_round records not written: ${messageOf(err)}`] }
  }
}

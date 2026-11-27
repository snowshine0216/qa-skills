// qa-test-plan's records for the backfill (design-backfill.md T35, decision 7). I/O, read-only. A transcript folder
// is priced by the skill's own gatherPlanRounds (one record per closed owner-review round). A folder with no closed
// round gets the synthetic r1 (syntheticRound.mjs), priced from the transcripts when the run is transcript-sourced,
// else left for the ledger overlay. A ledger folder with closed rounds gives all its cost to the one round whose
// window holds every session start; sessions starting in different rounds, or after the last closed round, cannot
// be split cleanly from one ledger amount: PLAN_ROUNDS_SPLIT (blocking).
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { readTraceFile } from '../../../../../lib/run-trace/reportIo.mjs'
import { clipSessionUsage, sessionWindowOf, sessionsInOrder } from '../../../../../lib/task-metrics/clipUsage.mjs'
import { ownSessionsOf, readSessionUsage } from '../../../../../lib/task-metrics/ownCostIo.mjs'
import { planFactsOf } from '../../../../qa-test-plan/scripts/lib/metrics/planFacts.mjs'
import { roundIndexAt, planRounds } from '../../../../qa-test-plan/scripts/lib/metrics/rounds.mjs'
import { gatherPlanRounds } from '../../../../qa-test-plan/scripts/lib/metrics/writeIo.mjs'
import { planStageOf, syntheticPlanRecord } from './syntheticRound.mjs'

const SKILL = 'qa-test-plan'
const SYNTHETIC_EVIDENCE = Object.freeze(['trace.jsonl', 'test-plan.md', 'briefing.md', 'receipts/'])
const STATUS = /^Status:\s*([A-Za-z-]+)/m

const traceOf = (dir) => (existsSync(join(dir, 'trace.jsonl')) ? readTraceFile(dir).records : [])
const planStatusOf = (dir) => (existsSync(join(dir, 'test-plan.md')) ? STATUS.exec(readFileSync(join(dir, 'test-plan.md'), 'utf8'))?.[1] ?? null : null)

// The folder's stamped sessions with their transcript usage clipped to the stamp window (as the skill's writeIo does).
const transcriptSessions = ({ dir, now, projectsDir }) => sessionsInOrder(ownSessionsOf(dir, { skill: SKILL })).map((stamp) => {
  const window = sessionWindowOf(stamp, now.toISOString())
  const read = stamp.runtime === 'claude' ? readSessionUsage({ sessionId: stamp.sessionId, projectsDir }) : null
  const usage = read?.transcriptFound ? clipSessionUsage({ read, from: window.startedAt, to: window.endedAt }) : null
  return { sessionId: stamp.sessionId, runtime: stamp.runtime, ...window, usage }
})

const synthetic = ({ dir, traceRecords, now, projectsDir, transcript }) => ({
  records: [syntheticPlanRecord({
    folder: basename(dir), stage: planStageOf({ traceRecords, planStatus: planStatusOf(dir) }), endedAt: now.toISOString(),
    facts: planFactsOf(dir), evidence: SYNTHETIC_EVIDENCE.filter((rel) => existsSync(join(dir, rel))),
    sessions: transcript ? transcriptSessions({ dir, now, projectsDir }) : [],
  })],
  problems: [],
})

const ledgerRound = (rounds, run) => {
  const held = [...new Set(run.sessions.map((s) => (s.startedAt ? roundIndexAt(rounds, s.startedAt) : null)))]
  return held.length === 1 && held[0] !== null ? held[0] : null
}

/** { dir, run (inventory run), mainRoot, projectsDir, now, transcript } → { records, problems }. */
export const planRecords = ({ dir, run, mainRoot, projectsDir, now, transcript }) => {
  const traceRecords = traceOf(dir)
  const rounds = planRounds(traceRecords)
  if (rounds.length === 0) return synthetic({ dir, traceRecords, now, projectsDir, transcript })
  const { records } = gatherPlanRounds({ featureDir: dir, mainRoot, now, projectsDir, skillMdPath: '' })
  if (transcript) return { records, problems: [] }
  const n = ledgerRound(rounds, run)
  if (n === null) return { records: [], problems: [{ code: 'PLAN_ROUNDS_SPLIT', detail: 'its sessions do not all start inside one closed round' }] }
  return { records: records.filter((r) => r.task_id.endsWith(`:r${n}`)), problems: [] }
}

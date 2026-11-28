// writeRunMetrics: the end-step writer of a run's qa-task-metrics/v1 records (SPEC D4). I/O edge. Never throws into
// the run: a failure is a warning `metrics: <reason>` for the caller to record. Safe to call at every end step
// (handed-off, hand-resume, fix endings, every settling event): records merge with what is on disk, an earlier
// attempt never changes, and a settled evaluation is only ever set by a settling event (evaluate.mjs).
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { projectsDirOf } from '../../../../../lib/run-trace/usage/sessionFiles.mjs'
import { readTaskMetrics, taskMetricsPath, validateTaskMetrics, writeTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { assembleRecords } from './assemble.mjs'
import { earlierRecord } from './earlierIo.mjs'
import { readRunFacts } from './factsIo.mjs'
import { carryOver, mergeRecord } from './merge.mjs'
import { priceSessions } from './sessionsIo.mjs'

const present = (runDir, record) => ({ ...record, evidence: record.evidence.filter((rel) => existsSync(join(runDir, rel))) })

const stored = (runDir, taskId) => readTaskMetrics(runDir).find((r) => r.path === taskMetricsPath(runDir, taskId) && r.errors.length === 0)?.record ?? null

const finalRecord = async ({ runDir, facts, built }) => {
  const record = present(runDir, built.record)
  const existing = stored(runDir, record.task_id)
  if (existing) return mergeRecord(existing, record)
  if (built.taskType !== 'failure_triage') return record
  const earlier = await earlierRecord({ runDir, run: facts.run, taskId: record.task_id, roundId: record.round_id })
  return earlier ? carryOver({ record, earlier: earlier.record, parentChanged: earlier.parentChanged }) : record
}

const writeOne = async ({ runDir, facts, built, now }) => {
  const record = await finalRecord({ runDir, facts, built })
  const errors = validateTaskMetrics(record, { runDir })
  if (errors.length > 0) return { id: built.id, error: errors[0] }
  writeTaskMetrics(runDir, record, { now })
  return { id: built.id }
}

/**
 * @param {{ runDir: string, dataRoot: string, env?: object, now?: Date }} input
 * @returns {Promise<{ written: number, invalid: number, unavailable: number, warnings: string[] }>}
 */
export const writeRunMetrics = async ({ runDir, dataRoot, env = process.env, now = new Date() }) => {
  try {
    const facts = await readRunFacts({ runDir, dataRoot })
    if (!facts) return { written: 0, invalid: 0, unavailable: 0, warnings: ['metrics: run.json is missing'] }
    const stamps = [...facts.runStamps, ...facts.fixes.flatMap((f) => f.stamps)]
    const sessions = priceSessions(stamps, { projectsDir: projectsDirOf(env), codexHome: env.CODEX_HOME, dataRoot, runDir, now })
    const built = assembleRecords({ facts, sessions, now })
    const results = []
    for (const b of built) results.push(await writeOne({ runDir, facts, built: b, now }).catch((error) => ({ id: b.id, error: error.message.split('\n')[0] })))
    const bad = results.filter((r) => r.error)
    return {
      written: results.length - bad.length, invalid: bad.length, unavailable: built.filter((b) => b.record.llm_cost_source === 'unavailable').length,
      warnings: bad.map((r) => `metrics: ${r.id}: ${r.error}`),
    }
  } catch (error) {
    return { written: 0, invalid: 0, unavailable: 0, warnings: [`metrics: ${String(error.message).split('\n')[0]}`] }
  }
}

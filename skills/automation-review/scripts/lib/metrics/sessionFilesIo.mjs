// The saved scheduled sessions of `run.sh metrics backfill` (SPEC-areview-scheduled "Backfill"). I/O edge: lists
// logs/sessions, reads schedule-log.jsonl, finds each session's run (and a session D's case, from the run's fix
// facts) with sessionFiles.mjs, and applies it through recordSession (dryRun: nothing is written). Read-only apart
// from recordSession's own <run>/metrics/ writes. Never throws: a problem is the session's status.
import { join } from 'node:path'
import { runFolderOf, sessionLogsDir } from '../../../../../lib/qa-review/dataRoot.mjs'
import { readScheduleLines } from '../schedule/scheduleLogIo.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { readRunFacts } from './factsIo.mjs'
import { fixCaseAt, sessionTargetsOf } from './sessionFiles.mjs'
import { readSessionCost, recordSession } from './sessionIo.mjs'

const usdOf = (file) => readSessionCost(file).usd ?? null

const caseOf = async (dataRoot, target) => {
  if (target.letter !== 'D') return null
  const facts = await readRunFacts({ runDir: runFolderOf(dataRoot, target.runId), dataRoot }).catch(() => null)
  return facts ? fixCaseAt({ fixes: facts.fixes, startedAt: target.startedAt }) : null
}

const applyOne = async ({ dataRoot, now, dryRun }, target) => {
  const file = join(sessionLogsDir(dataRoot), target.name)
  const base = { file: target.name, letter: target.letter, runId: target.runId, caseId: null }
  if (target.runId === null) return { ...base, usd: usdOf(file), status: 'no-run-id' }
  const caseId = await caseOf(dataRoot, target)
  if (target.letter === 'D' && caseId === null) return { ...base, usd: usdOf(file), status: 'no-case' }
  const out = await recordSession({ dataRoot, now, dryRun, args: { file, letter: target.letter, runId: target.runId, caseKey: caseId } })
  return { ...base, caseId, usd: out.usd ?? usdOf(file), status: out.status, ...(out.warnings.length > 0 ? { warning: out.warnings[0] } : {}) }
}

/**
 * @param {{ dataRoot, now: Date, dryRun: boolean, inScope: (runId: string|null) => boolean }} input
 * @returns {Promise<{ file, letter, runId, caseId, usd, status, warning? }[]>} oldest first, one after the other
 */
export const backfillSessions = async ({ dataRoot, now, dryRun, inScope }) => {
  const names = await listNames(sessionLogsDir(dataRoot))
  const targets = sessionTargetsOf({ names, lines: await readScheduleLines(dataRoot) }).filter((t) => inScope(t.runId))
  const results = []
  for (const target of targets) results.push(await applyOne({ dataRoot, now, dryRun }, target))
  return results
}

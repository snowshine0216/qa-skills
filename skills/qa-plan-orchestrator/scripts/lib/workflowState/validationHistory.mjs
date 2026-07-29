// run.json.validation_history — initialised to [] at workflowStateDefaults.mjs
// and, until S3, written by nothing at all. BCIN-8194 finalized with an empty
// history alongside 4 `.rejected-*` round outputs and 2 halt artifacts on disk:
// the rejected rounds were preserved, the record of what rejected them was not.
//
// Entries are appended to run.json ON DISK from inside runValidations, because
// the failure path THROWS (haltOnValidationFailure) and the phase therefore
// never reaches its own saveState. That is also why mergeValidationHistory
// exists: saveState persists the IN-MEMORY run that loadState read at the START
// of the phase, so a passing round's entry would otherwise be truncated away by
// the phase's own save. Same shape as stickyFlag.mjs's mergeTraceWriteFailures,
// and folded at the same place (runStateIO.saveState).
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describeReadFailure, readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

export const VALIDATION_HISTORY_KEY = 'validation_history'

const runJsonPath = (runDir) => join(runDir, 'run.json')
const refused = (reason) => ({ recorded: false, reason })

function historyOf(run) {
  const history = run?.[VALIDATION_HISTORY_KEY]
  return Array.isArray(history) ? history : []
}

// An empty check list is a phase that ran NO validators. Calling that `pass`
// would reproduce, in the record itself, the silent success this step exists to
// remove — so it is `not_yet_evaluated`, the same verdict the S6 gate uses for a
// run still in flight.
function verdictOf(validators) {
  if (validators.length === 0) return 'not_yet_evaluated'
  return validators.every((validator) => validator?.ok) ? 'pass' : 'fail'
}

/** Pure: one round's post-validation outcome, as it lands in run.json. */
export function buildValidationEntry({ phaseId, attempt, validators = [], timestamp } = {}) {
  const list = Array.isArray(validators) ? validators : []
  return {
    phase: phaseId,
    attempt,
    verdict: verdictOf(list),
    at: timestamp,
    validators: list,
  }
}

/** Pure: `run` with one more round appended. */
export function withValidationEntry(run, entry) {
  return { ...run, [VALIDATION_HISTORY_KEY]: [...historyOf(run), entry] }
}

/**
 * Pure: fold an on-disk history back into an in-memory run object.
 *
 * The longer history wins, mirroring mergeTraceWriteFailures' "higher count
 * wins" — rounds accumulate, they never reset. Only the on-disk writer ever
 * appends, so disk is a superset of what the phase loaded; taking the longer
 * side keeps that true in both directions without assuming it.
 */
export function mergeValidationHistory(run, onDisk) {
  if (!onDisk || typeof onDisk !== 'object') return run
  const disk = historyOf(onDisk)
  return disk.length > historyOf(run).length ? { ...run, [VALIDATION_HISTORY_KEY]: disk } : run
}

/**
 * Record one round in run.json. Never throws — a reporting channel must not be
 * able to break post-validation.
 *
 * The two refusals mirror stickyFlag.mjs exactly: a run directory that does not
 * exist is NOT created (an unfinalized run.json is what `--resume` resolves
 * against, and a reporting path must never mint a run that never ran), and an
 * unparseable run.json is NOT overwritten (a truncated state file is evidence of
 * the crash under investigation).
 */
export async function recordValidationHistory(runDir, entry) {
  if (!existsSync(runDir)) return refused(`run directory does not exist: ${runDir}`)

  let run
  try {
    run = await readJson(runJsonPath(runDir), {})
  } catch (error) {
    return refused(`run.json is unreadable (${describeReadFailure(error)}); left untouched`)
  }

  try {
    await writeJsonAtomic(runJsonPath(runDir), withValidationEntry(run, entry))
    return { recorded: true, reason: '' }
  } catch (error) {
    return refused(`run.json is unwritable (${error.code || error.message})`)
  }
}

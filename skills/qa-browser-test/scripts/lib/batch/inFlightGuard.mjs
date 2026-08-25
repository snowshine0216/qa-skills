// CRITICAL 2 (post-checklist-3 review) — the guard that makes `prep-batch` honour its own
// documented contract ("spends no attempt, appends no event — safe to re-run").
//
// prepBatch used to overwrite batches/prepared_batch.json unconditionally. Once
// dispatch-batch has written scenario_start events, `generationFor` returns attemptCount+1,
// so a re-prep silently retargets generation N+1 for units that are still IN FLIGHT. The
// reviewer reproduced the full damage with two units each carrying a genuine
// attempts/1/result.json `status: pass`:
//   - commit-batch throws BATCH_NOT_DISPATCHED — the finished gen-1 results can no longer be
//     committed through the batch verbs at all;
//   - dispatch-batch passes every check on the new record (eligibility consults no in-flight
//     state, and reconcileFromDisk folds only the CANONICAL result.json, never
//     attempts/<gen>/result.json) and RE-BOOKS a second irreversible attempt — a second real
//     MicroStrategy login each, against the ~5-failed-login lockout budget;
//   - commit-batch on the N+1 record then classifies the real gen-1 results as
//     `stale_generation` and silently discards them.
// Classic serial and parallel managed dispatches both use attempts/<gen>/result.json;
// this guard protects prepared-batch replacement specifically, regardless of lane count.
//
// So: refuse. The override exists because "refuse" must never become an unrecoverable wall —
// an operator who has genuinely abandoned an in-flight batch can set the env var, and gets a
// loud warning naming the units whose attempts are about to be stranded.
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readEvents, resolveActiveUnitStart } from '../unit-commit/eventsLogger.mjs'

export const PREP_BATCH_FORCE_VAR = 'QA_BROWSER_PREP_BATCH_FORCE'

const TRUTHY_RE = /^(1|true|yes|on)$/i

// Pure: is the explicit re-prep override set? Read from the SAME merged env (env + .env) the
// lane count and credentials come from, so it works through run.sh's batch verbs — which
// exit before the parsed env exports are sourced.
export function isPrepBatchForceEnabled(envLike) {
  const raw = (envLike ?? {})[PREP_BATCH_FORCE_VAR]
  return typeof raw === 'string' && TRUTHY_RE.test(raw.trim())
}

// Pure: is this request's exact recorded generation still active? Ordered reduction is
// required because a late older terminal must not clear a newer start.
function isDispatched(events, request) {
  return Boolean(resolveActiveUnitStart(events, {
    kind: 'scenario', unitId: request.unit_id, attempt: request.generation,
  }))
}

/**
 * Pure: unit ids in `record` that have been dispatched at their recorded generation and have
 * NOT since committed — the attempts a re-prep would strand.
 */
export function inFlightUnitIds(record, events) {
  const requests = Array.isArray(record?.requests) ? record.requests : []
  return requests
    .filter((request) => isDispatched(events, request))
    .map((r) => r.unit_id)
}

function inFlightError(unitIds) {
  const err = new Error(
    `BATCH_IN_FLIGHT: the prepared batch on disk has ${unitIds.length} dispatched-but-uncommitted ` +
    `request(s) — ${unitIds.join(', ')}. Re-preparing would retarget generation N+1, strand those ` +
    `attempts (commit-batch would then reject them as stale_generation) and let dispatch-batch spend ` +
    `a SECOND real login each. Run commit-batch first; set ${PREP_BATCH_FORCE_VAR}=1 only if those ` +
    `attempts are genuinely abandoned.`
  )
  err.code = 'BATCH_IN_FLIGHT'
  err.units = unitIds
  return err
}

/**
 * I/O: refuse (or, under the explicit override, loudly allow) a re-prep that would overwrite
 * an in-flight prepared batch. Reads only — never writes, never appends an event. Returns the
 * in-flight unit ids it found (empty when there is nothing in flight).
 *
 * Must be called AFTER reconcileFromDisk, so a unit whose canonical result.json has just been
 * folded in already carries its scenario_end and is correctly seen as committed.
 */
export async function assertNoInFlightBatch({ runDir, envConfig }) {
  const record = await readJson(join(runDir, 'batches', 'prepared_batch.json'), null)
  if (!record) return []
  const units = inFlightUnitIds(record, await readEvents(runDir))
  return units
}

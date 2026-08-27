// Five typed per-unit outcomes, decided by INSPECTING on-disk state (never guessed), in
// this fixed precedence:
//
//   1. already_committed — a prior `scenario_end` exists for this unit and prepared
//      generation.
//      Checked FIRST, before touching commitUnit (or even the filesystem), so a re-run
//      never re-commits — or re-writes meta.json/events.jsonl for — a unit that finished
//      earlier. Matching the generation is essential: a delayed end from an abandoned
//      attempt must not suppress the currently-booked result.
//   2. missing_result / stale_generation — checked before commitUnit using `output_path`
//      (the exact file commitCanonicalResult.mjs's promote-or-fallback logic would read — requestOutputPath
//      in prepBatch.mjs/dispatchBatch.mjs). If absent, the unit's `attempts/` dir is
//      inspected via the SAME `selectPromotableAttempt` predicate the commit boundary uses
//      internally — but ONLY generations with an actual `result.json` count as "present" (a
//      bare `attempts/<gen>/` dir can hold nothing but a `scratch/` subfolder, created
//      eagerly at dispatch by buildExecutionRequests/attemptScratchDir well before any
//      executor writes a result — counting that as "present" would misreport an untouched
//      generation as stale). `current_generation_absent` while a DIFFERENT generation
//      genuinely exists means the recorded one was superseded before landing
//      (`stale_generation`); anything else means nothing has landed yet (`missing_result`).
//   3. invalid_result — commitUnit was called (a result.json genuinely exists at the
//      recorded generation) and rejected it pre-write with a typed commit-rejection code
//      (RESULT_INVALID / OBJECT_COMPONENT_EVIDENCE_INVALID / OBJECT_RESULT_COMPONENTS_EMPTY
//      / OBJECT_RESULT_STATUS_CONFLICT / OBJECT_COMPONENT_STATUS_CONFLICT — the identical
//      Set handleCommitUnit, runStageSubCommands.mjs, maps to its own exit 3); code rides
//      along as `detail`.
//   4. committed — commitUnit accepted the result and returned normally.
//
// Any OTHER thrown error (e.g. V2_MANIFEST_REQUIRED — a systemic manifest-identity failure,
// not a defect in one unit's result) is NOT one of the five and propagates uncaught: the
// run cannot safely commit anything right now — a batch-level concern, not a per-unit one.
import { readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { commitUnit } from '../unit-commit/atomicUnitCommit.mjs'
import {
  scenarioContainerDir, attemptResultPath, assertManagedRequestOutputPath, selectPromotableAttempt,
} from '../unit-commit/unitContainer.mjs'
import { validatePreparedBatch } from './preparedBatch.mjs'
import { resolvePinnedSessionOwnerDir } from '../browser-session/sessionOwnerDir.mjs'
import {
  OBJECT_RESULT_COMPONENTS_EMPTY,
  OBJECT_COMPONENT_STATUS_CONFLICT,
  OBJECT_RESULT_STATUS_CONFLICT,
  OBJECT_COMPONENT_EVIDENCE_INVALID,
} from '../object-provisioning/objectsErrors.mjs'
import { underDispatchAdvanceLock } from '../dispatch-control/dispatchAdvanceLock.mjs'
import { inspectCommitAttemptFence } from '../dispatch-control/commitAttemptFence.mjs'

// The identical Set runStageSubCommands.mjs's handleCommitUnit maps to its own exit 3 —
// every code commitUnit can raise for a structurally-rejected result, always pre-write.
const INVALID_RESULT_CODES = new Set([
  'RESULT_INVALID',
  OBJECT_COMPONENT_EVIDENCE_INVALID,
  OBJECT_RESULT_COMPONENTS_EMPTY,
  OBJECT_RESULT_STATUS_CONFLICT,
  OBJECT_COMPONENT_STATUS_CONFLICT,
])

const TERMINAL_OUTCOMES = new Set(['committed', 'already_committed'])
function staleError(reason) {
  const err = new Error(`PREPARED_BATCH_STALE: ${reason}`)
  err.code = 'PREPARED_BATCH_STALE'
  return err
}

// Duplicated from dispatchBatch.mjs's identical private loader (precedent set by that
// file's own header: small structural helpers stay in lockstep by hand).
async function loadPreparedBatchOrThrow(runDir) {
  const path = join(runDir, 'batches', 'prepared_batch.json')
  const record = await readJson(path, null)
  if (!record) {
    const err = new Error(`NO_PREPARED_BATCH: no prepared batch at ${path} — run prep-batch first`)
    err.code = 'NO_PREPARED_BATCH'
    throw err
  }
  try {
    validatePreparedBatch(record)
    for (const request of record.requests) assertManagedRequestOutputPath(runDir, 'scenario', request)
  } catch (err) {
    if (err.code === 'INVALID_PREPARED_BATCH') throw staleError(`tampered/invalid prepared batch — ${err.message}`)
    throw err
  }
  return record
}

// Pure: has ANY request been booked as dispatched? Mirrors dispatchBatch.mjs's
// `isAlreadyDispatched` — the whole-batch precondition ("prep-batch ran, dispatch-batch
// never did"), distinct from `isCommitted` below.
function isDispatched(events, request) {
  return events.some((e) => e.kind === 'scenario_start' && e.stage === 'execution' &&
    e.attempt === request.generation && e.scenario_id === request.unit_id)
}

// Pure: has this prepared request's exact generation committed? A late terminal from an
// older attempt must not suppress the currently-booked generation's result.
function isCommitted(events, request) {
  return events.some((event) => event.kind === 'scenario_end' && event.stage === 'execution'
    && event.scenario_id === request.unit_id && event.attempt === request.generation)
}

// I/O (one readdir): stale vs missing, via the EXACT SAME selectPromotableAttempt
// predicate commitCanonicalResult.mjs's promotion gate uses. Only dirs with an actual
// result.json count as "present" (module header — scratch-only is not a finished attempt).
async function classifyUnpromoted(runDir, unitId, generation) {
  const attemptsRoot = join(scenarioContainerDir(runDir, unitId), 'attempts')
  const dirNames = await readdir(attemptsRoot).catch(() => [])
  const presentGenerations = dirNames
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && existsSync(attemptResultPath(runDir, 'scenario', unitId, n)))
  const decision = selectPromotableAttempt({ presentGenerations, currentGeneration: generation })
  return decision.reason === 'current_generation_absent' ? 'stale_generation' : 'missing_result'
}

// Best-effort commit of ONE request. Only an UNTYPED error (not in INVALID_RESULT_CODES)
// ever propagates from here — every typed rejection becomes a typed outcome instead (see
// module header for precedence).
async function commitOneRequest({ runDir, events, request, commit, sessionOwnerDir }) {
  const { unit_id: unitId, generation } = request

  if (isCommitted(events, request)) {
    return { unit_id: unitId, outcome: 'already_committed' }
  }
  if (!existsSync(request.output_path)) {
    const outcome = await classifyUnpromoted(runDir, unitId, generation)
    return { unit_id: unitId, outcome }
  }
  const termination = await inspectCommitAttemptFence({
    runDir, record: { ...request, stage: 'execution', unit_kind: 'scenario' },
  })
  if (termination) return { unit_id: unitId, outcome: 'termination_required' }
  try {
    await commit({
      runDir, kind: 'scenario', unitId, attempt: generation, generation,
      parallel: true, outputPath: request.output_path, sessionOwnerDir,
    })
    return { unit_id: unitId, outcome: 'committed' }
  } catch (err) {
    if (INVALID_RESULT_CODES.has(err.code)) {
      return { unit_id: unitId, outcome: 'invalid_result', detail: err.code }
    }
    throw err
  }
}

// Fold a dispatched prepared batch back into canonical state, best-effort.
async function commitBatchClaimed({ runDir, commit = commitUnit, sessionOwnerDir }) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('commitBatch: runDir must be a non-empty string')
  }
  const record = await loadPreparedBatchOrThrow(runDir)
  const effectiveSessionOwnerDir = resolvePinnedSessionOwnerDir({ persistedSessionOwnerDir: record.session_owner_dir,
    suppliedSessionOwnerDir: sessionOwnerDir, caller: 'commitBatch prepared batch' })
  const events = await readEvents(runDir)

  const anyDispatched = record.requests.some((r) => isDispatched(events, r))
  if (!anyDispatched) {
    const err = new Error('BATCH_NOT_DISPATCHED: no request in this prepared batch has been dispatched — run dispatch-batch first')
    err.code = 'BATCH_NOT_DISPATCHED'
    throw err
  }

  const outcomes = []
  for (const request of record.requests) {
    outcomes.push(await commitOneRequest({ runDir, events, request, commit,
      sessionOwnerDir: effectiveSessionOwnerDir }))
  }

  return { batch_hash: record.batch_hash, outcomes }
}

export function commitBatch(input) {
  return underDispatchAdvanceLock(input.runDir, input.dispatchAdvanceClaim,
    () => commitBatchClaimed(input))
}

// CLI adapter for runStage.mjs's `commit-batch <runDir>` sub-verb. Prints
// `{ batch_hash, outcomes }` — never a prompt/result body. Exit 0 iff every outcome is
// committed/already_committed; 1 if some unit is still unresolved (retry-safe, re-run once
// fixed); 2 on a typed/thrown batch-level failure (no prepared batch, never dispatched).
export async function runCommitBatchCli({ runDir, sessionOwnerDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    console.error('Usage: runStage.mjs commit-batch <runDir>')
    process.exit(1)
    return
  }
  let result
  try {
    result = await commitBatch({ runDir, sessionOwnerDir })
  } catch (err) {
    console.error(`commit-batch: ${err.message}`)
    process.exit(2)
    return
  }
  console.log(JSON.stringify(result, null, 2))
  const allSettled = result.outcomes.every((o) => TERMINAL_OUTCOMES.has(o.outcome))
  if (!allSettled) process.exit(1)
}

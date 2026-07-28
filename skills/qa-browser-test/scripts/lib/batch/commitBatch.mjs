// Task 8 (checklist 3, batch orchestration ergonomics, fix A7) — I/O layer for
// `commit-batch`, the THIRD verb in prep-batch -> dispatch-batch -> commit-batch. Folds a
// DISPATCHED batch's per-unit results back into canonical state, BEST-EFFORT: every
// request is attempted INDEPENDENTLY, and one unit's failure never stops or rolls back any
// other — the opposite of dispatch-batch's validate-all-then-book (booking spends an
// irreversible retry-budget attempt, so ONE bad request aborts the whole round; committing
// an already-finished result has no such all-or-nothing reason to wait on a sibling).
//
// Five typed per-unit outcomes, decided by INSPECTING on-disk state (never guessed), in
// this fixed precedence:
//
//   1. already_committed — a prior `scenario_end` event already exists for this unit_id.
//      Checked FIRST, before touching commitUnit (or even the filesystem), so a re-run
//      never re-commits — or re-writes meta.json/events.jsonl for — a unit that finished
//      earlier. A committed scenario is terminal (coverage-contract/eligibility.mjs's
//      TERMINAL_STATE gate refuses to ever redispatch it), so — unlike dispatch's own
//      idempotency check, which must match the exact recorded generation because the SAME
//      unit CAN be redispatched at a new generation — a commit is once-ever: matching on
//      unit_id alone is sufficient.
//   2. missing_result / stale_generation — checked BEFORE calling commitUnit, by first
//      testing the recorded generation's own `output_path` (the exact file
//      commitCanonicalResult.mjs's promote-or-fallback logic would read — requestOutputPath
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
import { scenarioContainerDir, attemptResultPath, selectPromotableAttempt } from '../unit-commit/unitContainer.mjs'
import { validatePreparedBatch } from './preparedBatch.mjs'
import {
  OBJECT_RESULT_COMPONENTS_EMPTY,
  OBJECT_COMPONENT_STATUS_CONFLICT,
  OBJECT_RESULT_STATUS_CONFLICT,
  OBJECT_COMPONENT_EVIDENCE_INVALID,
} from '../object-provisioning/objectsErrors.mjs'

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

// Pure: has this unit already been committed? Terminal (coverage-contract/eligibility.mjs's
// TERMINAL_STATE gate never redispatches it), so at most one `scenario_end` ever exists —
// matching on unit_id alone (not generation) is the robust check.
function isCommitted(events, unitId) {
  return events.some((e) => e.kind === 'scenario_end' && e.stage === 'execution' && e.scenario_id === unitId)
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
// module header for the full precedence).
async function commitOneRequest({ runDir, laneMode, events, request }) {
  const { unit_id: unitId, generation } = request

  if (isCommitted(events, unitId)) {
    return { unit_id: unitId, outcome: 'already_committed' }
  }
  if (!existsSync(request.output_path)) {
    const outcome = await classifyUnpromoted(runDir, unitId, generation)
    return { unit_id: unitId, outcome }
  }
  try {
    await commitUnit({
      runDir, kind: 'scenario', unitId, attempt: generation, generation,
      // CRITICAL 1 follow-through: only `parallel` uses the attempt-path layout. A
      // 'serial-fallback' batch is now narrowed by prep-batch to ONE laneless request on the
      // shared default account with serial-shaped paths (it used to keep the attempt layout
      // AND fan out across lanes — the same-account concurrency this whole chain forbids), so
      // it must be committed as serial or commitUnit would look for a result that will never
      // be at attempts/<gen>/result.json.
      parallel: laneMode === 'parallel',
    })
    return { unit_id: unitId, outcome: 'committed' }
  } catch (err) {
    if (INVALID_RESULT_CODES.has(err.code)) {
      return { unit_id: unitId, outcome: 'invalid_result', detail: err.code }
    }
    throw err
  }
}

// I/O: fold a DISPATCHED `<runDir>/batches/prepared_batch.json` back into canonical state,
// best-effort. See module header for the five typed outcomes and their precedence.
// @returns {Promise<{ batch_hash: string, outcomes: Array<{unit_id:string, outcome:string, detail?:string}> }>}
export async function commitBatch({ runDir }) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('commitBatch: runDir must be a non-empty string')
  }
  const record = await loadPreparedBatchOrThrow(runDir)
  const events = await readEvents(runDir)

  const anyDispatched = record.requests.some((r) => isDispatched(events, r))
  if (!anyDispatched) {
    const err = new Error('BATCH_NOT_DISPATCHED: no request in this prepared batch has been dispatched — run dispatch-batch first')
    err.code = 'BATCH_NOT_DISPATCHED'
    throw err
  }

  const outcomes = []
  for (const request of record.requests) {
    outcomes.push(await commitOneRequest({ runDir, laneMode: record.lane_mode, events, request }))
  }

  return { batch_hash: record.batch_hash, outcomes }
}

// CLI adapter for runStage.mjs's `commit-batch <runDir>` sub-verb. Prints
// `{ batch_hash, outcomes }` — never a prompt/result body. Exit 0 iff every outcome is
// committed/already_committed; 1 if some unit is still unresolved (retry-safe, re-run once
// fixed); 2 on a typed/thrown batch-level failure (no prepared batch, never dispatched).
export async function runCommitBatchCli({ runDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    console.error('Usage: runStage.mjs commit-batch <runDir>')
    process.exit(1)
    return
  }
  let result
  try {
    result = await commitBatch({ runDir })
  } catch (err) {
    console.error(`commit-batch: ${err.message}`)
    process.exit(2)
    return
  }
  console.log(JSON.stringify(result, null, 2))
  const allSettled = result.outcomes.every((o) => TERMINAL_OUTCOMES.has(o.outcome))
  if (!allSettled) process.exit(1)
}

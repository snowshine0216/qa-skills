import { mkdir, readFile, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { actionBudgetReservationDigest, measuredPlannedActiveSeconds, planExplorationReservation, validateActionBudgetState } from '../run-reporting/usageTiming.mjs'
import { deriveAuxiliaryBrowserAuthority, readExplorationCancellationAuthority, validateAuxiliaryBrowserAuthority } from '../execution-control/auxiliaryUsage.mjs'
import { proveUncommittedAuxiliaryAbsence } from '../execution-control/auxiliaryVoidProof.mjs'; import { readReservationBudgetSource, validateReservationBudgetSource } from './budgetSource.mjs'
export { explorationAllowanceSeconds, measuredPlannedActiveSeconds, planExplorationReservation } from '../run-reporting/usageTiming.mjs'
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
function assertIdentity(auxId, generation) { if (!SAFE_ID.test(auxId) || auxId === '.' || auxId === '..' || !Number.isInteger(generation) || generation < 1) throw fail('ACTION_BUDGET_IDENTITY_INVALID', 'auxiliary identity must be safe and positive') }
const budgetDir = (runDir) => join(runDir, 'exploration', 'action-budgets')
const budgetPath = (runDir, auxId, generation) => { assertIdentity(auxId, generation); return join(budgetDir(runDir), `${auxId}-${generation}.json`) }
export async function readControllerJournal(runDir, { strict = false } = {}) { const raw = await readFile(join(runDir, 'control', 'events.jsonl'), 'utf8').catch((error) => { if (error.code === 'ENOENT') return ''; throw error })
  const lines = raw.split('\n'); return lines.flatMap((line, index) => { if (!line) return []; try { const value = JSON.parse(line); if (strict && (value === null || typeof value !== 'object' || Array.isArray(value))) throw new Error('non-object record'); return [value] } catch {
    if (!strict && index === lines.length - 1) return []; throw new Error(`CONTROLLER_JOURNAL_CORRUPT: line ${index + 1}`) } }) }
function journaledCheckpoint(events, authority) {
  const candidates = events.map((event, index) => ({ event, position: index + 1 })).filter(({ event }) => event && !Array.isArray(event) && typeof event === 'object' && event.identity === `${authority.runId}:${authority.auxId}:${authority.generation}:${authority.sequence}`)
  if (candidates.length !== 1) return false; const { event, position } = candidates[0]
  return ['qbt-controller-event/v1', 'qbt-observation/v1'].includes(event.schema_version) && event.type === 'checkpoint' && event.run_id === authority.runId && event.kind === 'auxiliary' && event.unit_id === authority.auxId && event.generation === authority.generation && event.sequence === authority.sequence && event.checkpoint_digest === authority.digest && Number.isSafeInteger(authority.receiptCursor) && authority.receiptCursor >= position && authority.receiptCursor <= events.length && Number.isSafeInteger(authority.responseCursor) && authority.responseCursor >= authority.receiptCursor && authority.responseCursor <= events.length }
const seconds = (value) => Number.isFinite(value) && value >= 0 ? value : 0
async function assertBrowserAuthority(runDir, state) {
  if (state.browser_binding_state !== 'bound') throw fail('ACTION_GATEWAY_AUTHORITY_UNBOUND', 'reservation is not bound to a booking')
  const stored = validateAuxiliaryBrowserAuthority(state.browser_authority), expected = await deriveAuxiliaryBrowserAuthority(runDir, state.aux_id, state.generation)
  if (canonicalLeanJson(stored) !== canonicalLeanJson(expected)) throw fail('ACTION_GATEWAY_AUTHORITY_MISMATCH', 'stored authority differs from run booking')
  return state }
async function readBudgets(runDir) {
  const names = await readdir(budgetDir(runDir)).catch((error) => { if (error.code === 'ENOENT') return []; throw error })
  const states = await Promise.all(names.filter((name) => name.endsWith('.json')).map((name) => readJson(join(budgetDir(runDir), name), null)))
  return Promise.all(states.map(async (raw) => { const state = validateActionBudgetState(raw); return state.browser_binding_state === 'bound'
    ? assertBrowserAuthority(runDir, state) : state })) }
const accounting = (states) => states.reduce((totals, state) => ({ spent: totals.spent + (state?.status === 'settled'
  ? seconds(state.spent_seconds) : 0), outstanding: totals.outstanding + (state?.status === 'reserved'
  ? seconds(state.reserved_seconds) : 0) }), { spent: 0, outstanding: 0 })
const underCommitLock = (input, work) => withCommitLock(input.runDir, work, input.commitClaim ? { claim: input.commitClaim } : {})
const attemptDir = (input) => join(input.runDir, 'auxiliary', input.auxId, 'attempts', String(input.generation))
async function currentActionAuthority(input, state) {
  const dir = attemptDir(input)
  const receipt = await readJson(join(dir, 'checkpoint_receipt.json'), null), sequence = receipt?.highest_contiguous_sequence
  const checkpoint = Number.isInteger(sequence) ? await readJson(join(dir, 'checkpoints', `${sequence}.json`), null) : null
  const response = await readJson(join(dir, 'control_response.json'), null), ack = response && (await readJson(join(dir, 'control_acks', `${response.decision_sequence}.json`), null) ?? await readJson(join(dir, 'control_ack.json'), null))
  const [events, run] = await Promise.all([readControllerJournal(input.runDir, { strict: true }).catch(() => []), readJson(join(input.runDir, 'run.json'), null)])
  const checkpointDigest = checkpoint && sha256Bytes(canonicalLeanJson(checkpoint)), authority = { runId: run?.run_id, auxId: input.auxId, generation: input.generation }
  const accepted = checkpoint?.schema_version === 'qbt-observation/v1' && checkpoint.run_id === run?.run_id && checkpoint.kind === 'auxiliary' && checkpoint.unit_id === input.auxId && journaledCheckpoint(events, { ...authority, sequence, digest: checkpointDigest, receiptCursor: receipt.event_cursor, responseCursor: response?.evidence_cursor }) && state.permits.every((permit) => !permit.route_claim_digest || journaledCheckpoint(events, { ...authority, sequence: permit.checkpoint_sequence, digest: permit.checkpoint_digest, receiptCursor: permit.receipt_event_cursor, responseCursor: permit.response_evidence_cursor }))
  const priorSequence = Math.max(0, ...state.permits.map((permit) => permit.checkpoint_sequence ?? 0))
  const exact = checkpoint?.generation === input.generation && checkpoint.sequence === sequence && receipt.generation === input.generation && accepted && sequence > priorSequence && response?.generation === input.generation && typeof response.decision_id === 'string' && response.decision_id.length > 0 && Number.isSafeInteger(response.decision_sequence) && response.decision_sequence >= 1 && ['continue', 'await', 'stop_safe'].includes(response.decision) && ack?.generation === input.generation && ack.decision_id === response.decision_id && ack.decision_sequence === response.decision_sequence
  if (!exact) throw fail('ACTION_CONTROL_AUTHORITY_INVALID', 'fresh checkpoint, response, and ack are required')
  const projection = { checkpoint_sequence: sequence, checkpoint_digest: checkpointDigest, receipt_event_cursor: receipt.event_cursor, response_id: response.decision_id, response_sequence: response.decision_sequence, response_decision: response.decision, response_evidence_cursor: response.evidence_cursor, ack_digest: sha256Bytes(canonicalLeanJson(ack)) }
  return { ...projection, authority_digest: sha256Bytes(canonicalLeanJson(projection)) }
}
export async function readActionBudget(runDir, auxId, generation) { const state = await readJson(budgetPath(runDir, auxId, generation), null)
  if (!state) return null; const valid = validateActionBudgetState(state); return valid.browser_binding_state === 'bound' ? assertBrowserAuthority(runDir, valid) : valid
}
export async function reserveActionBudget(input) {
  return underCommitLock(input, async () => {
    const path = budgetPath(input.runDir, input.auxId, input.generation), existing = await readJson(path, null)
    if (existing) { const state = await readActionBudget(input.runDir, input.auxId, input.generation); await validateReservationBudgetSource({ runDir: input.runDir, state }); return Object.freeze(state) }
    const source = await readReservationBudgetSource({ runDir: input.runDir }), plannedActiveSeconds = source.plannedActiveSeconds
    const totals = accounting(await readBudgets(input.runDir)), plan = planExplorationReservation({ plannedActiveSeconds,
      spentSeconds: totals.spent, outstandingReservedSeconds: totals.outstanding, overallRemainingSeconds: source.overallRemainingSeconds })
    if (!plan.admitted) throw fail('ACTION_BUDGET_EXHAUSTED', plan.reason)
    const reservedAt = source.measurementAt, draft = { schema_version: 'qbt-exploration-action-budget/v1', aux_id: input.auxId,
      generation: input.generation, status: 'reserved', authority_version: 2, planned_active_seconds: plannedActiveSeconds,
      allowance_seconds: plan.allowanceSeconds, reserved_seconds: plan.reservedSeconds, reserved_at: reservedAt, deadline: new Date(
        Date.parse(reservedAt) + plan.reservedSeconds * 1000).toISOString(), planned_source_digest: source.plannedSourceDigest,
      planned_receipt_refs: source.plannedReceiptRefs, overall_deadline: source.overallDeadline, deadline_sources: source.deadlineSources, measurement_at: source.measurementAt,
      permits_total: plan.permits, permits: [], browser_binding_state: 'unbound', browser_authority: null }
    const state = { ...draft, reservation_digest: actionBudgetReservationDigest(draft) }
    await mkdir(dirname(path), { recursive: true }); await writeJsonAtomic(path, state)
    return Object.freeze(state)
  }) }
export async function bindActionBudgetBrowserAuthority(input) {
  return underCommitLock(input, async () => {
    const path = budgetPath(input.runDir, input.auxId, input.generation), state = validateActionBudgetState(await readJson(path, null))
    if (state.status !== 'reserved') throw fail('ACTION_BUDGET_NOT_ACTIVE', 'reservation is not active'); await validateReservationBudgetSource({ runDir: input.runDir, state })
    const authority = await deriveAuxiliaryBrowserAuthority(input.runDir, input.auxId, input.generation)
    if (state.browser_binding_state === 'bound') { if (canonicalLeanJson(state.browser_authority) !== canonicalLeanJson(authority)) throw fail(
      'ACTION_GATEWAY_AUTHORITY_CONFLICT', 'booked browser authority changed'); return Object.freeze(state) }
    const bound = { ...state, browser_binding_state: 'bound', browser_authority: authority }; await writeJsonAtomic(path, bound); return Object.freeze(bound)
  }) }
export async function voidUncommittedActionBudget(input) {
  return underCommitLock(input, async () => {
    const path = budgetPath(input.runDir, input.auxId, input.generation), state = validateActionBudgetState(await readJson(path, null))
    if (state.status === 'voided') return Object.freeze(state)
    if (state.status !== 'reserved' || state.browser_binding_state !== 'unbound' || state.permits.length !== 0) throw fail('ACTION_BUDGET_VOID_UNSAFE', 'reservation is active')
    const proof = await proveUncommittedAuxiliaryAbsence(input.runDir, input.auxId, input.generation)
    if (!Object.values(proof).every(Boolean)) throw fail('ACTION_BUDGET_VOID_UNSAFE', 'pointer, booking, actor, start, or lease exists')
    const voidedAt = new Date((input.clock ?? Date.now)()).toISOString(), proofBody = { ...proof, aux_id: input.auxId,
      generation: input.generation, voided_at: voidedAt }, voidReceipt = { ...proofBody, proof_digest: sha256Bytes(canonicalLeanJson(proofBody)) }
    const voided = { ...state, status: 'voided', spent_seconds: 0, refunded_seconds: state.reserved_seconds, void_receipt: voidReceipt }
    await writeJsonAtomic(path, voided); return Object.freeze(voided)
  }) }
export async function consumeActionPermit(input) {
  return underCommitLock(input, async () => {
    const state = await readActionBudget(input.runDir, input.auxId, input.generation)
    if (state?.status !== 'reserved') throw fail('ACTION_BUDGET_NOT_ACTIVE', 'reservation is not active'); await assertBrowserAuthority(input.runDir, state)
    const source = await validateReservationBudgetSource({ runDir: input.runDir, state })
    const replay = input.routeClaimDigest && state.permits.find((permit) => permit.route_claim_digest === input.routeClaimDigest)
    if (replay) return Object.freeze({ ...replay, replayed: true })
    if (state.permits.some((permit) => permit.response_decision === 'stop_safe'
        || permit.invocation_outcome === 'timed_out' || permit.invocation_outcome === null)) {
      throw fail('ACTION_PERMIT_LATCHED', 'prior in-flight, stop, or timeout forbids another action')
    }
    const nextSequence = state.permits.length + 1
    const legacy = input.actionSequence === undefined && input.routeClaimDigest === undefined
    if (!legacy && input.actionSequence !== nextSequence) throw fail(
      'ACTION_ROUTE_SEQUENCE_MISMATCH', `action ${input.actionSequence} is not permit ${nextSequence}`)
    const control = legacy ? null : await currentActionAuthority(input, state), now = (input.clock ?? Date.now)()
    const remaining = Math.floor((Date.parse(source.effective_deadline) - now) / 1000)
    if (remaining <= 0) throw fail('ACTION_DEADLINE_EXPIRED', 'reservation deadline passed')
    if (state.permits.length >= state.permits_total) throw fail('ACTION_PERMIT_EXHAUSTED', `action ${state.permits.length + 1} is not permitted`)
    const permit = { sequence: nextSequence, consumed_at: new Date(now).toISOString(),
      timeout_seconds: Math.min(30, remaining), ...(legacy ? {} : { route_claim_digest: input.routeClaimDigest,
        ...control, invocation_outcome: null, termination_request_state: null }) }
    await writeJsonAtomic(budgetPath(input.runDir, input.auxId, input.generation), { ...state, permits: [...state.permits, permit] })
    return Object.freeze(permit)
  }) }
export async function recordActionPermitOutcome(input) {
  return underCommitLock(input, async () => {
    const state = await readActionBudget(input.runDir, input.auxId, input.generation); await assertBrowserAuthority(input.runDir, state)
    const prior = state?.permits?.find((permit) => permit.sequence === input.sequence)
    if (!prior) throw fail('ACTION_PERMIT_UNKNOWN', `permit ${input.sequence} is absent`)
    if (!prior.route_claim_digest && input.invocationOutcome === undefined) {
      const legacy = { ...prior, completed_at: new Date(input.completedAt).toISOString(), elapsed_seconds: seconds(input.elapsedSeconds),
        timed_out: input.timedOut === true, overshoot_seconds: seconds(input.overshootSeconds),
        ...(input.refused ? { refused: true, refusal_reason: input.refusalReason } : {}) }
      if (prior.completed_at && canonicalLeanJson(prior) !== canonicalLeanJson(legacy)) throw fail(
        'ACTION_PERMIT_OUTCOME_CONFLICT', `permit ${input.sequence} already settled`)
      const permits = state.permits.map((permit) => permit.sequence === input.sequence ? legacy : permit); await writeJsonAtomic(
        budgetPath(input.runDir, input.auxId, input.generation), { ...state, permits })
      return Object.freeze(legacy)
    }
    const outcomeFields = { invocation_outcome: input.invocationOutcome,
      termination_request_state: input.terminationRequestState, exit_status: input.exitStatus ?? null,
      signal: input.signal ?? null, error_code: input.errorCode ?? null, termination_request_digest: input.terminationRequestDigest ?? null }
    const body = input.invocationOutcome === null ? { ...prior, ...outcomeFields }
      : { ...prior, completed_at: new Date(input.completedAt).toISOString(),
        elapsed_seconds: seconds(input.elapsedSeconds), timed_out: input.timedOut === true,
        overshoot_seconds: seconds(input.overshootSeconds), ...outcomeFields,
        ...(input.refused ? { refused: true, refusal_reason: input.refusalReason } : {}) }
    const { permit_outcome_digest: _priorDigest, ...projection } = body
    const outcome = { ...body, permit_outcome_digest: sha256Bytes(canonicalLeanJson(projection)) }
    const terminationUpdate = prior.invocation_outcome === outcome.invocation_outcome && ['pending', 'request_failed'].includes(
      prior.termination_request_state) && ['requested', 'request_failed'].includes(outcome.termination_request_state)
    if (prior.permit_outcome_digest && canonicalLeanJson(prior) !== canonicalLeanJson(outcome)
        && !terminationUpdate) {
      throw fail('ACTION_PERMIT_OUTCOME_CONFLICT', `permit ${input.sequence} already settled`)
    }
    const permits = state.permits.map((permit) => permit.sequence === input.sequence ? outcome : permit); await writeJsonAtomic(
      budgetPath(input.runDir, input.auxId, input.generation), { ...state, permits })
    return Object.freeze(outcome)
  }) }
export async function terminateInFlightActionPermit(input) {
  return underCommitLock(input, async () => {
    const path = budgetPath(input.runDir, input.auxId, input.generation), state = await readActionBudget(input.runDir, input.auxId, input.generation)
    const authority = await readExplorationCancellationAuthority(input.runDir, input.result)
    if (!authority) throw fail('ACTION_TERMINATION_AUTHORITY_INVALID', 'exact cancellation authority is required')
    const digest = authority.termination.confirmation.receipt_digest, marked = state.permits.filter((permit) => permit.refusal_reason === 'confirmed_termination')
    if (marked.some((permit) => permit.termination_receipt_sha256 !== digest)) throw fail('ACTION_PERMIT_OUTCOME_CONFLICT', 'termination receipt differs from permit outcome')
    const pending = state.permits.filter((permit) => !permit.completed_at)
    if (pending.length === 0) return Object.freeze(state); if (state.status !== 'reserved') throw fail('ACTION_BUDGET_NOT_ACTIVE', 'reservation is not active')
    if (pending.length !== 1) throw fail('ACTION_PERMIT_OUTCOME_CONFLICT', 'multiple actions are incomplete')
    const completedAt = Date.parse(input.result.finished_at), elapsed = Math.max(0, (completedAt - Date.parse(pending[0].consumed_at)) / 1000), legacy = !pending[0].route_claim_digest
    const { permit_outcome_digest: _priorDigest, ...pendingBody } = pending[0], body = { ...pendingBody, completed_at: input.result.finished_at,
      elapsed_seconds: elapsed, timed_out: true, overshoot_seconds: Math.max(0, elapsed - pending[0].timeout_seconds),
      refused: true, refusal_reason: 'confirmed_termination', termination_receipt_sha256: digest,
      ...(legacy ? {} : { invocation_outcome: 'refused', termination_request_state: 'requested',
        exit_status: null, signal: null, error_code: null, termination_request_digest: authority.termination.request.termination_request_digest }) }
    const outcome = legacy ? body : { ...body, permit_outcome_digest: sha256Bytes(canonicalLeanJson(body)) }
    const permits = state.permits.map((permit) => permit.sequence === outcome.sequence ? outcome : permit)
    const next = { ...state, permits }; await writeJsonAtomic(path, next); return Object.freeze(next)
  }) }
export async function settleActionBudget(input) {
  return underCommitLock(input, async () => {
    const path = budgetPath(input.runDir, input.auxId, input.generation), state = validateActionBudgetState(await readJson(path, null)); await assertBrowserAuthority(input.runDir, state)
    const receiptPath = join(input.runDir, 'auxiliary', input.auxId, 'attempts', String(input.generation), 'terminal_actor_receipt.json')
    const receipt = await readJson(receiptPath, null), result = await readJson(join(input.runDir, 'auxiliary', input.auxId, 'result.json'), null)
    const cancellation = result?.outcome === 'cancelled' ? await readExplorationCancellationAuthority(input.runDir, result) : null
    const started = Date.parse(result?.started_at), finished = Date.parse(result?.finished_at), measured = result?.active_seconds
    if (receipt?.schema_version !== 'qbt-auxiliary-terminal-receipt/v1'
        || receipt.aux_id !== input.auxId || receipt.generation !== input.generation || typeof receipt.outcome !== 'string'
        || !/^[a-f0-9]{64}$/.test(receipt.canonical_result_sha256 ?? '') || result?.schema_version !== 'qbt-auxiliary-result/v1'
        || result.aux_id !== input.auxId || result.generation !== input.generation
        || receipt.outcome !== result.outcome || receipt.finished_at !== result.finished_at
        || !Number.isFinite(started) || !Number.isFinite(finished) || finished < started
        || !(Number.isFinite(measured) && measured >= 0 && measured * 1000 <= finished - started || measured === null && result.active_seconds_provenance === 'unavailable')
        || (result.outcome === 'cancelled' && !cancellation) || receipt.canonical_result_sha256 !== sha256Bytes(canonicalLeanJson(result))
        || (input.terminalReceipt && canonicalLeanJson(input.terminalReceipt) !== canonicalLeanJson(receipt))) {
      throw fail('ACTION_BUDGET_RECEIPT_INVALID', 'exact terminal receipt is required')
    }
    const terminalReceiptSha256 = sha256Bytes(canonicalLeanJson(receipt)), spentSeconds = measured === null ? state.reserved_seconds : Math.min(state.reserved_seconds, measured)
    const settled = { ...state, status: 'settled', terminal_receipt_sha256: terminalReceiptSha256,
      spent_seconds: spentSeconds, refunded_seconds: state.reserved_seconds - spentSeconds,
      ...(cancellation && measured === null ? { spend_provenance: 'termination_full_charge' } : {}) }
    if (state?.status === 'settled') { if (canonicalLeanJson(state) !== canonicalLeanJson(settled)) throw fail(
      'ACTION_BUDGET_SETTLEMENT_CONFLICT', 'terminal settlement differs'); return Object.freeze(state) }
    if (state?.status !== 'reserved') throw fail('ACTION_BUDGET_NOT_ACTIVE', 'reservation is absent')
    await writeJsonAtomic(path, settled); return Object.freeze(settled)
  }) }

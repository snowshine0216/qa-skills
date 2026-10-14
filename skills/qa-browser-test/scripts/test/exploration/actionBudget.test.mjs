import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import {
  consumeActionPermit,
  bindActionBudgetBrowserAuthority,
  explorationAllowanceSeconds,
  measuredPlannedActiveSeconds,
  planExplorationReservation,
  readActionBudget,
  recordActionPermitOutcome,
  reserveActionBudget,
  settleActionBudget,
} from '../../lib/exploration/actionBudget.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { commitPlannedActiveReceipt, freezePlannedResult,
  readExactTerminalEvent } from '../../lib/unit-commit/plannedActiveReceipt.mjs'
import { validateActionBudgetState } from '../../lib/run-reporting/usageTiming.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { cli as runStageCli } from '../execution-control/fixtures/policyAuthorityFixture.mjs'

const measured = (kind, seconds) => ({
  kind, completed: true, duration_ms: seconds * 1000, timing_source: 'executor_span',
})
const browserAuthority = { executable: 'playwright-cli', session: 'qa-run-charter',
  session_owner_dir: '/checkout' }
async function seedBudgetAuthority(runDir) {
  const pointerPath = join(runDir, 'context', 'execution_policy_commit.json')
  if (await readFile(pointerPath, 'utf8').catch(() => null)) return
  const manifest = { coverage_contract_version: 3, plan_sha256: '7'.repeat(64),
    units: [{ unit_id: 'planned-A' }] }
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1',
    mode: 'enforce', plan_digest: manifest.plan_sha256,
    manifest_digest: sha256Bytes(canonicalLeanJson(manifest)),
    budgets: { exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest, bindings: [] }
  const policyPath = join(runDir, 'context', 'policy.json')
  const bindingsPath = join(runDir, 'context', 'bindings.json')
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), canonicalLeanJson(manifest))
  await writeFile(join(runDir, 'run.json'), canonicalLeanJson({ run_id: 'run-1' }))
  await writeFile(join(runDir, 'task.json'), canonicalLeanJson({}))
  await writeFile(policyPath, canonicalLeanJson(policy))
  await writeFile(bindingsPath, canonicalLeanJson(bindings))
  const adoption = runStageCli(runDir, 'adopt-execution-policy',
    '--policy-file', policyPath, '--bindings-file', bindingsPath)
  if (adoption.status !== 0) throw new Error(adoption.stderr || 'policy adoption failed')
  const planned = { scenario_id: 'planned-A', status: 'pass',
    started_at: '2026-09-24T00:00:00.000Z', completed_at: '2026-09-24T00:50:00.000Z' }
  const frozen = await freezePlannedResult({ runDir, kind: 'scenario',
    unitId: 'planned-A', generation: 1, result: planned })
  await appendEvent(runDir, { kind: 'scenario_end', stage: 'execution', attempt: 1,
    id: 'planned-A', scenario_id: 'planned-A', status: 'pass',
    timestamp: planned.completed_at, canonical_result_sha256: frozen.resultDigest })
  const terminalEvent = await readExactTerminalEvent({ runDir, kind: 'scenario',
    unitId: 'planned-A', generation: 1, resultDigest: frozen.resultDigest })
  await commitPlannedActiveReceipt({ runDir, kind: 'scenario', unitId: 'planned-A',
    generation: 1, frozenResult: planned, resultDigest: frozen.resultDigest,
    terminalEvent, meta: {} })
}
async function seedBrowserBooking(input) {
  const dispatchDir = join(input.runDir, 'dispatch')
  await mkdir(dispatchDir, { recursive: true })
  await writeFile(join(input.runDir, 'run.json'), JSON.stringify({
    run_id: 'run-1', pw_session_name: browserAuthority.session,
  }))
  const path = join(dispatchDir, 'stage_pool_requests.json')
  const rows = JSON.parse(await readFile(path, 'utf8').catch(() => '[]'))
  if (!rows.some((row) => row.unit_id === input.auxId && row.generation === input.generation)) {
    rows.push({ stage: 'execution', unit_kind: 'auxiliary', unit_id: input.auxId,
      generation: input.generation, session: browserAuthority.session,
      session_owner_dir: browserAuthority.session_owner_dir,
      dispatch_identity: dispatchIdentity({ kind: 'auxiliary', unitId: input.auxId,
        generation: input.generation, requestDigest: sha256Bytes(canonicalLeanJson({
          aux_id: input.auxId, generation: input.generation,
        })) }) })
    await writeFile(path, JSON.stringify(rows))
  }
}
async function reserve(input) {
  await seedBudgetAuthority(input.runDir)
  await seedBrowserBooking(input)
  await reserveActionBudget(input)
  return bindActionBudgetBrowserAuthority(input)
}
async function consumePermit(input, sequence, clock) {
  const attempt = join(input.runDir, 'auxiliary', input.auxId, 'attempts',
    String(input.generation))
  const checkpoint = { schema_version: 'qbt-observation/v1', run_id: 'run-1',
    unit_id: input.auxId, kind: 'auxiliary',
    generation: input.generation, sequence }
  const response = { generation: input.generation, decision_sequence: sequence,
    decision_id: `decision-${sequence}`, decision: 'continue', evidence_cursor: sequence }
  const ack = { generation: input.generation, decision_sequence: sequence,
    decision_id: response.decision_id }
  await mkdir(join(attempt, 'checkpoints'), { recursive: true })
  await writeFile(join(attempt, 'checkpoints', `${sequence}.json`), canonicalLeanJson(checkpoint))
  await writeFile(join(attempt, 'checkpoint_receipt.json'), canonicalLeanJson({
    generation: input.generation, highest_contiguous_sequence: sequence, event_cursor: sequence }))
  await writeFile(join(attempt, 'control_response.json'), canonicalLeanJson(response))
  await mkdir(join(attempt, 'control_acks'), { recursive: true })
  await writeFile(join(attempt, 'control_acks', `${sequence}.json`), canonicalLeanJson(ack))
  await appendControllerEvent(input.runDir, { schema_version: 'qbt-controller-event/v1',
    type: 'checkpoint', identity: `run-1:${input.auxId}:${input.generation}:${sequence}`,
    checkpoint_digest: sha256Bytes(canonicalLeanJson(checkpoint)), ...checkpoint })
  return consumeActionPermit({ ...input, actionSequence: sequence,
    routeClaimDigest: sha256Bytes(`claim-${sequence}`), clock })
}
const auxiliaryResult = (activeSeconds = 120) => ({
  schema_version: 'qbt-auxiliary-result/v1', aux_id: 'charter-1', generation: 1,
  outcome: 'passed', started_at: '2026-09-24T01:00:00.000Z',
  finished_at: '2026-09-24T01:05:00.000Z', active_seconds: activeSeconds,
  ...(activeSeconds === null ? { active_seconds_provenance: 'unavailable' } : {}),
})
async function persistTerminal(runDir, result = auxiliaryResult()) {
  const root = join(runDir, 'auxiliary', result.aux_id)
  const attemptDir = join(root, 'attempts', String(result.generation))
  await mkdir(attemptDir, { recursive: true })
  await writeFile(join(root, 'result.json'), JSON.stringify(result))
  const receipt = { schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: result.aux_id,
    generation: result.generation, outcome: result.outcome, finished_at: result.finished_at,
    canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)) }
  await writeFile(join(attemptDir, 'terminal_actor_receipt.json'), JSON.stringify(receipt))
  return receipt
}

describe('exploration action budget', () => {
  afterEach(() => vi.useRealTimers())
  it('sums measured completed planned agent time across parallel lanes only', () => {
    const records = [
      measured('scenario', 2_000), measured('scenario', 2_000), measured('object', 1_000),
      { ...measured('auxiliary', 900) },
      { ...measured('scenario', 700), completed: false },
      { ...measured('object', 600), timing_source: 'orchestrator_envelope' },
      { kind: 'standalone', completed: true, duration_ms: 500_000, timing_source: 'executor_span' },
    ]
    expect(measuredPlannedActiveSeconds(records)).toBe(5_000)
    expect(explorationAllowanceSeconds(5_000)).toBe(1_000)
    expect(explorationAllowanceSeconds(1)).toBe(600)
    expect(explorationAllowanceSeconds(100_000)).toBe(3_600)
  })

  it('applies the overall budget when present and leaves it unbounded when absent', () => {
    expect(planExplorationReservation({ plannedActiveSeconds: 4_000 }))
      .toMatchObject({ admitted: true, reservedSeconds: 300, permits: 12 })
    expect(planExplorationReservation({ plannedActiveSeconds: 4_000, overallRemainingSeconds: 45 }))
      .toMatchObject({ admitted: true, reservedSeconds: 45 })
    expect(planExplorationReservation({ plannedActiveSeconds: 4_000, overallRemainingSeconds: 29 }))
      .toMatchObject({ admitted: false, reason: 'below_minimum_reservation' })
    expect(planExplorationReservation({ plannedActiveSeconds: 4_000,
      spentSeconds: 500, outstandingReservedSeconds: 300 }))
      .toMatchObject({ admitted: false, reason: 'below_minimum_reservation' })
  })

  it('refuses action thirteen and preserves reserved budget across crash settlement', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-budget-'))
    const now = Date.parse('2026-09-24T01:00:00.000Z')
    const input = { runDir, auxId: 'charter-1', generation: 1,
      plannedUsage: [measured('scenario', 3_600)], now, clock: () => now, browserAuthority }
    const reserved = await reserve(input)
    expect(reserved).toMatchObject({ status: 'reserved', reserved_seconds: 300,
      permits_total: 12, permits: [] })

    for (let index = 0; index < 12; index += 1) {
      const permit = await consumePermit({ runDir, auxId: 'charter-1', generation: 1 },
        index + 1, () => now + index * 1000)
      expect(permit.sequence).toBe(index + 1)
      await recordActionPermitOutcome({ runDir, auxId: 'charter-1', generation: 1,
        sequence: permit.sequence, completedAt: now + index * 1000, elapsedSeconds: 0,
        timedOut: false, overshootSeconds: 0, invocationOutcome: 'succeeded',
        terminationRequestState: 'not_required', exitStatus: 0 })
    }
    await expect(consumePermit({ runDir, auxId: 'charter-1', generation: 1 },
      13, () => now + 13_000))
      .rejects.toMatchObject({ code: 'ACTION_PERMIT_EXHAUSTED' })

    const restarted = await reserve(input)
    expect(restarted.permits).toHaveLength(12)
    expect(restarted.reserved_seconds).toBe(300)
    const receipt = await persistTerminal(runDir)
    const settled = await settleActionBudget({ runDir, auxId: 'charter-1', generation: 1,
      terminalReceipt: receipt, activeSeconds: 120 })
    expect(settled).toMatchObject({ status: 'settled', spent_seconds: 120, refunded_seconds: 180 })
    await expect(settleActionBudget({ runDir, auxId: 'charter-1', generation: 1,
      terminalReceipt: receipt, activeSeconds: 120 })).resolves.toEqual(settled)
    await expect(settleActionBudget({ runDir, auxId: 'charter-1', generation: 1,
      terminalReceipt: { ...receipt, outcome: 'failed' }, activeSeconds: 120 }))
      .rejects.toMatchObject({ code: 'ACTION_BUDGET_RECEIPT_INVALID' })
    expect((await readActionBudget(runDir, 'charter-1', 1)).refunded_seconds).toBe(180)
  })

  it('charges uncertain reservations fully until an exact terminal receipt refunds once', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-uncertain-'))
    const plannedUsage = [measured('scenario', 3_000)]
    await reserve({ runDir, auxId: 'charter-1', generation: 1,
      plannedUsage, now: 0, clock: () => 0, browserAuthority })
    const second = await reserve({ runDir, auxId: 'charter-2', generation: 1,
      plannedUsage, now: 0, clock: () => 0, browserAuthority })
    expect(second.reserved_seconds).toBe(300)
    await expect(reserve({ runDir, auxId: 'charter-3', generation: 1,
      plannedUsage, now: 0, clock: () => 0, browserAuthority }))
      .rejects.toMatchObject({ code: 'ACTION_BUDGET_EXHAUSTED' })
  })

  it('rejects a permit after the durable reservation deadline', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-deadline-'))
    vi.useFakeTimers(); vi.setSystemTime(0)
    await reserve({ runDir, auxId: 'charter-1', generation: 1,
      plannedUsage: [measured('scenario', 3_000)], now: 0, clock: () => 0, browserAuthority })
    vi.setSystemTime(300_001)
    await expect(consumePermit({ runDir, auxId: 'charter-1', generation: 1 },
      1, () => 300_001)).rejects.toMatchObject({ code: 'ACTION_DEADLINE_EXPIRED' })
  })

  it.each([
    ['null exit', { exit_status: null }],
    ['nonzero exit', { exit_status: 7 }],
    ['signal', { signal: 'SIGTERM' }],
    ['error', { error_code: 'EIO' }],
    ['termination state', { termination_request_state: 'requested',
      termination_request_digest: 'd'.repeat(64) }],
  ])('rejects impossible succeeded permit tuple with %s', async (_label, patch) => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-tuple-'))
    await reserve({ runDir, auxId: 'charter-1', generation: 1,
      plannedUsage: [measured('scenario', 3_000)], clock: () => 0, browserAuthority })
    const permit = await consumePermit({ runDir, auxId: 'charter-1', generation: 1 }, 1, () => 0)
    await recordActionPermitOutcome({ runDir, auxId: 'charter-1', generation: 1,
      sequence: permit.sequence, completedAt: 1_000, elapsedSeconds: 1,
      timedOut: false, overshootSeconds: 0, invocationOutcome: 'succeeded',
      terminationRequestState: 'not_required', exitStatus: 0 })
    const budget = await readActionBudget(runDir, 'charter-1', 1)
    const { permit_outcome_digest: _digest, ...body } = budget.permits[0]
    const forgedBody = { ...body, ...patch }
    const forged = { ...forgedBody,
      permit_outcome_digest: sha256Bytes(canonicalLeanJson(forgedBody)) }

    expect(() => validateActionBudgetState({ ...budget, permits: [forged] }))
      .toThrowError(expect.objectContaining({ code: 'ACTION_BUDGET_STATE_INVALID' }))
  })

  it('settles spend from canonical measured result instead of caller input', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-settlement-authority-'))
    await reserve({ runDir, auxId: 'charter-1', generation: 1,
      plannedUsage: [measured('scenario', 3_000)], clock: () => 0, browserAuthority })
    const receipt = await persistTerminal(runDir, auxiliaryResult(300))
    const settled = await settleActionBudget({ runDir, auxId: 'charter-1', generation: 1,
      terminalReceipt: receipt, activeSeconds: 0 })
    expect(settled).toMatchObject({ spent_seconds: 300, refunded_seconds: 0 })
  })

  it('fully charges an exact terminal receipt when active time is unavailable', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-action-unmeasured-settlement-'))
    await reserve({ runDir, auxId: 'charter-1', generation: 1,
      plannedUsage: [measured('scenario', 3_000)], clock: () => 0, browserAuthority })
    const receipt = await persistTerminal(runDir, auxiliaryResult(null))
    const settled = await settleActionBudget({ runDir, auxId: 'charter-1', generation: 1,
      terminalReceipt: receipt })
    expect(settled).toMatchObject({ status: 'settled', spent_seconds: 300,
      refunded_seconds: 0 })
  })

})

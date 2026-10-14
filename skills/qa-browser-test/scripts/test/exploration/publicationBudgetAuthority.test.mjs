import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import { auxiliaryIdentity, auxiliaryProposalDigest, auxiliaryProposalEnvelope } from '../../lib/execution-control/auxiliaryIdentity.mjs'
import { bindActionBudgetBrowserAuthority, consumeActionPermit, reserveActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { readReservationBudgetSource, validateReservationBudgetSource } from '../../lib/exploration/budgetSource.mjs'
import { actionBudgetReservationDigest, validateActionBudgetState } from '../../lib/run-reporting/usageTiming.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { commitPlannedActiveReceipt, freezePlannedResult, readExactTerminalEvent } from '../../lib/unit-commit/plannedActiveReceipt.mjs'
const sha = (char) => char.repeat(64)
const result = { scenario_id: 'planned-A', status: 'pass', steps_total: 1, steps_pass: 1, started_at: '2026-09-24T00:00:00.000Z', completed_at: '2026-09-24T01:00:00.000Z' }
async function seedPlannedReceipt(runDir, unitId, value) {
  const frozen = await freezePlannedResult({ runDir, kind: 'scenario', unitId, generation: 1, result: value })
  await appendEvent(runDir, { kind: 'scenario_end', stage: 'execution', attempt: 1, id: unitId, scenario_id: unitId, status: value.status, timestamp: value.completed_at, canonical_result_sha256: frozen.resultDigest })
  const event = await readExactTerminalEvent({ runDir, kind: 'scenario', unitId, generation: 1, resultDigest: frozen.resultDigest })
  await commitPlannedActiveReceipt({ runDir, kind: 'scenario', unitId, generation: 1, frozenResult: value, resultDigest: frozen.resultDigest, terminalEvent: event, meta: {} })
}
async function seedAuthority({ deadline = '2026-09-24T02:00:00.000Z', version = 3, unitIds = ['planned-A'] } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-budget-source-'))
  const manifest = { coverage_contract_version: version, plan_sha256: sha('7'), units: version === 1 ? unitIds : unitIds.map((unit_id) => ({ unit_id })) }
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce', plan_digest: manifest.plan_sha256, manifest_digest: sha256Bytes(canonicalLeanJson(manifest)), budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest, bindings: [] }
  const policyDigest = sha256Bytes(canonicalLeanJson(policy))
  const policyPath = join(runDir, 'context', 'policy.json')
  const bindingsPath = join(runDir, 'context', 'bindings.json')
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), canonicalLeanJson(manifest))
  await writeFile(join(runDir, 'run.json'), canonicalLeanJson({ run_id: 'run-1', deadline }))
  await writeFile(join(runDir, 'task.json'), canonicalLeanJson(version === 1 ? { scenarios: [{ id: 'planned-A', priority: 'P2', status: 'pass' }] } : {}))
  await writeFile(policyPath, canonicalLeanJson(policy))
  await writeFile(bindingsPath, canonicalLeanJson(bindings))
  await writeFile(join(runDir, 'context', 'execution_policy_commit.json'), canonicalLeanJson({ schema_version: 'qbt-execution-policy-commit/v1', status: 'committed', publication_source: 'operator', policy_digest: policyDigest, bindings_digest: sha256Bytes(canonicalLeanJson(bindings)), policy_path: policyPath, bindings_path: bindingsPath }))
  await seedPlannedReceipt(runDir, 'planned-A', result)
  return { runDir, policyDigest, manifest }
}
async function seedBooking(runDir, auxId, generation) {
  const authority = { session: 'qa-run-charter', session_owner_dir: '/checkout' }
  const run = JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8'))
  await writeFile(join(runDir, 'run.json'), canonicalLeanJson({ ...run, pw_session_name: authority.session }))
  await mkdir(join(runDir, 'dispatch'), { recursive: true })
  await writeFile(join(runDir, 'dispatch', 'stage_pool_requests.json'), canonicalLeanJson([{
    stage: 'execution', unit_kind: 'auxiliary', unit_id: auxId, generation, session: authority.session, session_owner_dir: authority.session_owner_dir,
    dispatch_identity: dispatchIdentity({ kind: 'auxiliary', unitId: auxId, generation,
      requestDigest: sha256Bytes(canonicalLeanJson({ aux_id: auxId, generation })) }),
  }]))
}
async function seedLegacyPointer(files, state, { minimal = false, forgedIdentity = false } = {}) {
  const dir = join(files.runDir, 'exploration', 'commits')
  await mkdir(dir, { recursive: true })
  const identity = { aux_id: state.aux_id, generation: state.generation, reservation_digest: state.reservation_digest }
  if (minimal) {
    await writeFile(join(dir, `${state.aux_id}.json`), canonicalLeanJson({ reservation_identity: identity }))
    return state
  }
  const envelope = { schema_version: 'qbt-auxiliary/v1', subtype: 'exploration', run_id: 'run-1', scope: { account: 'mstr1' }, reset_epoch: 1,
    parent_planned_ids: ['planned-A'], body: { base_plan_digest: files.manifest.plan_sha256, base_manifest_digest: sha256Bytes(canonicalLeanJson(files.manifest)) },
    budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {} }
  const proposalDigest = forgedIdentity ? sha('8') : auxiliaryProposalDigest(envelope)
  const auxId = forgedIdentity ? state.aux_id : auxiliaryIdentity({ ...envelope, proposal_digest: proposalDigest })
  const frozen = { ...auxiliaryProposalEnvelope(envelope), proposal_digest: proposalDigest, aux_id: auxId }
  const sourceFingerprint = sha256Bytes(canonicalLeanJson(frozen))
  const charter = { schema_version: 'qbt-exploration/v1', charter_id: auxId, generation: state.generation, proposal_digest: proposalDigest, source_fingerprint: sourceFingerprint, base_plan_digest: files.manifest.plan_sha256,
    base_manifest_digest: sha256Bytes(canonicalLeanJson(files.manifest)) }
  const auxiliary = { ...frozen, source_fingerprint: sourceFingerprint }
  const publishedIdentity = { ...identity, aux_id: auxId }
  await Promise.all([mkdir(join(files.runDir, 'exploration', 'charters'), { recursive: true }),
    mkdir(join(files.runDir, 'auxiliary', auxId), { recursive: true })])
  await Promise.all([
    writeFile(join(files.runDir, 'exploration', 'charters', `${auxId}.json`), canonicalLeanJson(charter)),
    writeFile(join(files.runDir, 'auxiliary', auxId, 'manifest.json'), canonicalLeanJson(auxiliary)),
    writeFile(join(dir, `${auxId}.json`), canonicalLeanJson({ schema_version: 'qbt-exploration-commit/v1', aux_id: auxId, proposal_digest: proposalDigest, base_policy_digest: files.policyDigest, charter_digest: sha256Bytes(canonicalLeanJson(charter)), auxiliary_digest: sha256Bytes(canonicalLeanJson(auxiliary)), reservation_identity: publishedIdentity }))])
  return { ...state, aux_id: auxId }
}
afterEach(() => vi.useRealTimers())
describe('publication budget authority', () => {
  it('derives v2 reservation authority from immutable planned receipts and configured deadline', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-09-24T01:30:00.000Z'))
    const files = await seedAuthority()
    const state = await reserveActionBudget({ runDir: files.runDir, auxId: 'charter-1', generation: 1, plannedUsage: [], overallRemainingSeconds: 1, clock: () => 0 })
    expect(state).toMatchObject({ authority_version: 2, planned_active_seconds: 3600,
      reserved_seconds: 300, reserved_at: '2026-09-24T01:30:00.000Z', measurement_at: '2026-09-24T01:30:00.000Z',
      overall_deadline: { source: 'run.deadline', value: '2026-09-24T02:00:00.000Z' },
      planned_receipt_refs: [{ kind: 'scenario', unit_id: 'planned-A', generation: 1, receipt_digest: expect.stringMatching(/^[a-f0-9]{64}$/) }],
      planned_source_digest: expect.stringMatching(/^[a-f0-9]{64}$/),
      deadline_sources: { normalized: {
        'run.budget_deadline': null, 'run.deadline': '2026-09-24T02:00:00.000Z', 'task.budget_deadline': null, 'task.deadline': null,
      } }, reservation_digest: expect.stringMatching(/^[a-f0-9]{64}$/) })
    const { planned_source_digest: _, ...omitted } = state
    const forged = { ...omitted, reservation_digest: actionBudgetReservationDigest(omitted) }
    expect(() => validateActionBudgetState(forged)).toThrowError(expect.objectContaining({ code: 'ACTION_BUDGET_STATE_INVALID' }))
  })
  it('fails closed on malformed deadlines or a modified referenced receipt', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-09-24T01:30:00.000Z'))
    const malformed = await seedAuthority({ deadline: '2026-09-24 02:00:00' })
    await expect(readReservationBudgetSource({ runDir: malformed.runDir })).rejects.toMatchObject({ code: 'ACTION_BUDGET_DEADLINE_INVALID' })
    const files = await seedAuthority()
    const state = await reserveActionBudget({ runDir: files.runDir, auxId: 'charter-1', generation: 1 })
    const receiptPath = join(files.runDir, 'scenarios', 'planned-A', 'attempts', '1', 'planned_active_receipt.json')
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
    await writeFile(receiptPath, canonicalLeanJson({ ...receipt, duration_ms: 1 }))
    await expect(validateReservationBudgetSource({ runDir: files.runDir, state })).rejects.toMatchObject({ code: 'PLANNED_ACTIVE_RECEIPT_INVALID' })
  })
  it('tightens each gateway permit to an earlier live deadline and never extends a frozen one', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-09-24T01:30:00.000Z'))
    const files = await seedAuthority()
    const input = { runDir: files.runDir, auxId: 'charter-1', generation: 1 }
    const state = await reserveActionBudget(input)
    await seedBooking(files.runDir, input.auxId, input.generation)
    await bindActionBudgetBrowserAuthority(input)
    const run = JSON.parse(await readFile(join(files.runDir, 'run.json'), 'utf8'))
    await writeFile(join(files.runDir, 'run.json'), canonicalLeanJson({ ...run, deadline: '2026-09-24T01:30:20.000Z' }))
    const permit = await consumeActionPermit(input)
    expect(permit.timeout_seconds).toBe(20)
    await writeFile(join(files.runDir, 'run.json'), canonicalLeanJson({ ...run, deadline: '2026-09-24T05:00:00.000Z' }))
    const authority = await validateReservationBudgetSource({ runDir: files.runDir, state })
    expect(authority.effective_deadline).toBe(state.deadline)
  })
  it('keeps a frozen reservation valid when later planned generations and metadata appear', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-09-24T01:30:00.000Z'))
    const files = await seedAuthority()
    const state = await reserveActionBudget({ runDir: files.runDir, auxId: 'charter-1', generation: 1 })
    const later = { ...result, started_at: '2026-09-24T01:00:00.000Z', completed_at: '2026-09-24T01:01:00.000Z' }
    const frozen = await freezePlannedResult({ runDir: files.runDir, kind: 'scenario',
      unitId: 'planned-A', generation: 2, result: later })
    await appendEvent(files.runDir, { kind: 'scenario_end', stage: 'execution', attempt: 2,
      id: 'planned-A', scenario_id: 'planned-A', status: 'pass',
      timestamp: later.completed_at, canonical_result_sha256: frozen.resultDigest })
    const event = await readExactTerminalEvent({ runDir: files.runDir, kind: 'scenario',
      unitId: 'planned-A', generation: 2, resultDigest: frozen.resultDigest })
    await commitPlannedActiveReceipt({ runDir: files.runDir, kind: 'scenario',
      unitId: 'planned-A', generation: 2, frozenResult: later,
      resultDigest: frozen.resultDigest, terminalEvent: event, meta: {} })
    await writeFile(join(files.runDir, 'task.json'), canonicalLeanJson({ updated_at: '2026-09-24T01:31:00.000Z' }))
    await expect(validateReservationBudgetSource({ runDir: files.runDir, state }))
      .resolves.toMatchObject({ effective_deadline: state.deadline })
  })
  it('tightens a legacy reservation against the current configured deadline', async () => {
    const files = await seedAuthority({ deadline: '2026-09-24T01:40:00.000Z' })
    const state = { aux_id: 'legacy-1', generation: 1, reservation_digest: sha('9'),
      deadline: '2026-09-24T02:00:00.000Z' }
    await expect(validateReservationBudgetSource({ runDir: files.runDir, state }))
      .rejects.toMatchObject({ code: 'ACTION_BUDGET_LEGACY_UNPOINTED' })
    const publishedState = await seedLegacyPointer(files, state)
    await expect(validateReservationBudgetSource({ runDir: files.runDir,
      state: publishedState })).resolves.toEqual({
      effective_deadline: '2026-09-24T01:40:00.000Z',
      live_deadline: { source: 'run.deadline', value: '2026-09-24T01:40:00.000Z' },
    })
  })
  it('rejects a minimal forged pointer as legacy publication proof', async () => {
    const files = await seedAuthority()
    const state = { aux_id: 'legacy-forged', generation: 1,
      reservation_digest: sha('9'), deadline: '2026-09-24T03:00:00.000Z' }
    await seedLegacyPointer(files, state, { minimal: true })
    await expect(validateReservationBudgetSource({ runDir: files.runDir, state }))
      .rejects.toMatchObject({ code: 'ACTION_BUDGET_LEGACY_POINTER_INVALID' })
  })
  it('rejects self-consistent prepared content with forged auxiliary identity', async () => {
    const files = await seedAuthority()
    const state = { aux_id: 'legacy-self-consistent', generation: 1,
      reservation_digest: sha('9'), deadline: '2026-09-24T03:00:00.000Z' }
    const publishedState = await seedLegacyPointer(files, state, { forgedIdentity: true })
    await expect(validateReservationBudgetSource({ runDir: files.runDir, state: publishedState }))
      .rejects.toMatchObject({ code: 'ACTION_BUDGET_LEGACY_POINTER_INVALID' })
  })
  it('rejects calendar-invalid ISO deadlines instead of normalizing them', async () => {
    const files = await seedAuthority({ deadline: '2026-02-30T02:00:00.000Z' })
    await expect(readReservationBudgetSource({ runDir: files.runDir }))
      .rejects.toMatchObject({ code: 'ACTION_BUDGET_DEADLINE_INVALID' })
  })
  it('holds a digest-bearing planned generation even when its attempt directory is absent', async () => {
    const files = await seedAuthority()
    await appendEvent(files.runDir, { kind: 'scenario_end', stage: 'execution', attempt: 2,
      id: 'planned-A', scenario_id: 'planned-A', status: 'pass',
      timestamp: '2026-09-24T01:01:00.000Z', canonical_result_sha256: 'b'.repeat(64) })
    await expect(readReservationBudgetSource({ runDir: files.runDir }))
      .rejects.toMatchObject({ code: 'PLANNED_RESULT_REPAIR_UNPROVEN' })
  })
  it('derives v1 planned membership from frozen string IDs and ignores mutable task extras', async () => {
    const files = await seedAuthority({ version: 1 })
    const task = JSON.parse(await readFile(join(files.runDir, 'task.json'), 'utf8'))
    await writeFile(join(files.runDir, 'task.json'), canonicalLeanJson({ ...task, scenarios: [
      ...task.scenarios, { id: 'mutable-extra', priority: 'P2', status: 'pass' },
    ] }))
    await seedPlannedReceipt(files.runDir, 'mutable-extra', { ...result,
      scenario_id: 'mutable-extra', completed_at: '2026-09-24T03:00:00.000Z' })
    const source = await readReservationBudgetSource({ runDir: files.runDir })
    expect(source.plannedActiveSeconds).toBe(3_600)
    expect(source.plannedReceiptRefs.map((ref) => ref.unit_id)).toEqual(['planned-A'])
  })
  it('does not derive v1 membership from mutable task rows when frozen units are empty', async () => {
    const files = await seedAuthority({ version: 1, unitIds: [] })
    const source = await readReservationBudgetSource({ runDir: files.runDir })
    expect(source.plannedActiveSeconds).toBe(0)
    expect(source.plannedReceiptRefs).toEqual([])
  })
})

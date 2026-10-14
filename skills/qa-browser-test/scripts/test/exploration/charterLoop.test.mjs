import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { runControlTick } from '../../lib/execution-control/controlTick.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { evaluateCharterAdmission } from '../../lib/exploration/charterAdmission.mjs'
import { appendCharterDisposition, projectCharterDisposition, readCharterJournal } from '../../lib/exploration/charterJournal.mjs'
import { explorationObservationDigest } from '../../lib/exploration/charters.mjs'
import { actionBudgetReservationDigest } from '../../lib/run-reporting/usageTiming.mjs'
import { authority as baseAuthority, charter as charterFixture } from './fixtures/charterValidationFixtures.mjs'
async function fixture(priority = 'P2', version = 3, { missingId = false } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-charter-loop-'))
  const planDigest = '7'.repeat(64)
  const unitId = missingId ? undefined : 'planned-A'
  const manifest = { coverage_contract_version: version, plan_sha256: planDigest,
    ...(version === 2 ? { execution_units: [{ id: unitId, source_scenario_id: 'source-A', priority,
      initial_status: 'pending' }], source_scenarios: [{ id: 'source-A' }], checks: [] }
      : { units: [{ unit_id: 'planned-A', priority }] }) }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: planDigest, manifest_digest: manifestDigest, budgets: { exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: planDigest, manifest_digest: manifestDigest,
    bindings: [{ unit_id: 'planned-A', requires: [] }] }
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), canonicalLeanJson(manifest))
  await writeFile(join(runDir, 'run.json'), canonicalLeanJson({ run_id: 'run-1' }))
  if (version <= 2) await writeFile(join(runDir, 'task.json'), canonicalLeanJson({ scenarios: [{
    id: version === 2 ? 'source-A' : missingId ? 'missing-A' : 'planned-A', priority, status: 'pending' }] }))
  await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  const charter = charterFixture({ run_id: 'run-1', base_plan_digest: planDigest,
    base_manifest_digest: manifestDigest })
  const authority = { ...baseAuthority, run_id: 'run-1',
    base_plan_digest: planDigest, base_manifest_digest: manifestDigest }
  const auxiliary = { schema_version: 'qbt-auxiliary/v1', aux_id: charter.charter_id,
    run_id: charter.run_id, subtype: 'exploration', scope: charter.scope,
    reset_epoch: charter.reset_epoch, parent_planned_ids: ['planned-A'],
    proposal_digest: charter.proposal_digest, source_fingerprint: charter.source_fingerprint,
    body: { oracle: charter.oracle, base_plan_digest: charter.base_plan_digest,
      base_manifest_digest: charter.base_manifest_digest,
      parent_requirement_ids: charter.parent_requirement_ids,
      prerequisite_ids: charter.prerequisite_ids, risk_source: {
        ref: charter.risk.source_ref, sha256: charter.risk.source_sha256 },
      fixture_lease: charter.fixture_lease, lineage: charter.lineage },
    budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {} }
  const budgetDraft = { schema_version: 'qbt-exploration-action-budget/v1',
    aux_id: charter.charter_id, generation: 1, status: 'reserved', planned_active_seconds: 0,
    allowance_seconds: 600, reserved_seconds: 300, reserved_at: '2026-09-24T00:00:00.000Z',
    deadline: '2026-09-24T00:05:00.000Z', permits_total: 12, permits: [],
    browser_binding_state: 'unbound', browser_authority: null }
  const budget = { ...budgetDraft, reservation_digest: actionBudgetReservationDigest(budgetDraft) }
  const pointer = { schema_version: 'qbt-exploration-commit/v1', aux_id: charter.charter_id,
    proposal_digest: charter.proposal_digest,
    base_policy_digest: sha256Bytes(canonicalLeanJson(policy)),
    charter_digest: sha256Bytes(canonicalLeanJson(charter)),
    auxiliary_digest: sha256Bytes(canonicalLeanJson(auxiliary)),
    reservation_identity: { aux_id: charter.charter_id, generation: charter.generation,
      reservation_digest: budget.reservation_digest } }
  await writeFile(join(runDir, 'coverage_v3_unit_journal.json'), canonicalLeanJson({ events: [] }))
  await mkdir(join(runDir, 'exploration', 'charters'), { recursive: true })
  await mkdir(join(runDir, 'exploration', 'commits'), { recursive: true })
  await mkdir(join(runDir, 'exploration', 'action-budgets'), { recursive: true })
  await mkdir(join(runDir, 'auxiliary', charter.charter_id), { recursive: true })
  await writeFile(join(runDir, 'exploration', 'charters', `${charter.charter_id}.json`), canonicalLeanJson(charter))
  await writeFile(join(runDir, 'exploration', 'commits', `${charter.charter_id}.json`), canonicalLeanJson(pointer))
  await writeFile(join(runDir, 'auxiliary', charter.charter_id, 'manifest.json'), canonicalLeanJson(auxiliary))
  await writeFile(join(runDir, 'exploration', 'action-budgets', `${charter.charter_id}-1.json`),
    canonicalLeanJson(budget))
  const checkpoint = { schema_version: 'qbt-observation/v1', run_id: charter.run_id,
    unit_id: charter.charter_id, kind: 'auxiliary', generation: charter.generation,
    sequence: 1, step_or_check_id: 'exploration', observation_kind: 'hypothesis',
    observed_at: '2026-09-24T00:00:00.000Z', summary: 'Four-row result observed',
    source_fingerprint: charter.source_fingerprint, scope: charter.scope,
    ...observation, applicability: 'available', known_absence: false }
  await appendControllerEvent(runDir, { schema_version: 'qbt-controller-event/v1',
    type: 'checkpoint', identity: `${charter.run_id}:${charter.charter_id}:1:1`,
    checkpoint_digest: sha256Bytes(canonicalLeanJson(checkpoint)), ...checkpoint })
  const receiptDir = join(runDir, 'auxiliary', charter.charter_id, 'attempts', '1')
  await mkdir(receiptDir, { recursive: true })
  await writeFile(join(receiptDir, 'checkpoint_receipt.json'), canonicalLeanJson({
    schema_version: 'qbt-checkpoint-receipt/v1', generation: 1,
    highest_contiguous_sequence: 1, event_cursor: 1, rejected_sequences: [] }))
  return { runDir, manifest, charter, authority }
}
const observation = { status: 'observed', metric: { kind: 'row_count', value: 4 },
  evidence_refs: ['evidence/four-row.json'] }
const decisionInput = (files, overrides = {}) => ({ charter: files.charter,
  authority: files.authority, observation, history: [], applicability: 'available',
  known_absence: false,
  trusted_observation_digests: [explorationObservationDigest(observation, files.charter)],
  parentPlannedIds: ['planned-A'], currentLease: files.charter.fixture_lease,
  requiredWork: [{ unit_id: 'planned-A', priority: 'P2', runnable: true }],
  plannedActiveSeconds: 3_600, spentSeconds: 0, outstandingReservedSeconds: 0,
  activeExplorationCount: 0, ...overrides })
describe('adaptive exploration charter loop', () => {
  it('admits a discriminating followup within budget without changing planned coverage', async () => {
    const files = await fixture()
    const before = await readFile(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')
    const publishCharter = vi.fn(async ({ charter, next_action: nextAction }) => ({
      status: 'published', aux_id: `aux-${'a'.repeat(64)}`, generation: 1,
      booking_handoff: { aux_id: `aux-${'a'.repeat(64)}`, generation: 1 },
      charter, next_action: nextAction,
    }))
    const tick = await runControlTick({ runDir: files.runDir,
      explorationDecision: decisionInput(files), publishCharter })
    expect(tick.exploration_decision).toMatchObject({ state: 'admitted',
      reason: 'weak_oracle_held', next_action: { id: 'load-eleven-rows' },
      publication_receipt: { booking_handoff: { generation: 1 } } })
    expect(publishCharter).toHaveBeenCalledWith(expect.objectContaining({
      charter: expect.objectContaining({ depth: 1, followup_count: 1 }),
      next_action: expect.objectContaining({ id: 'load-eleven-rows' }),
    }))
    expect(publishCharter.mock.calls[0][0].charter).not.toHaveProperty('charter_id')
    expect(await readFile(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')).toBe(before)
    expect(tick.auxiliary_requests).toEqual([])
  })
  it.each([
    ['required_priority', { requiredWork: [{ unit_id: 'P0', priority: 'P0', runnable: true }] }],
    ['active_exploration', { activeExplorationCount: 1 }],
    ['lease_mismatch', { currentLease: { lease_id: 'other' } }],
    ['budget_exhausted', { spentSeconds: 720 }],
    ['prerequisite_held', { prerequisiteHeld: true }],
    ['required_priority_unknown', { requiredWork: null }],
    ['budget_unavailable', { plannedActiveSeconds: null }],
  ])('blocks %s before publication', async (reason, overrides) => {
    const files = await fixture()
    const result = await evaluateCharterAdmission({ runDir: files.runDir,
      ...decisionInput(files, overrides) })
    expect(result).toMatchObject({ state: 'blocked', reason })
  })
  it('journals committed auxiliary risk outcomes idempotently without planned credit', async () => {
    const files = await fixture()
    const result = { schema_version: 'qbt-auxiliary-result/v1', aux_id: files.charter.charter_id,
      generation: 1, run_id: files.charter.run_id,
      proposal_digest: files.charter.proposal_digest,
      source_fingerprint: files.charter.source_fingerprint, scope: files.charter.scope,
      reset_epoch: files.charter.reset_epoch, outcome: 'failed', observations: [],
      evidence_refs: [`auxiliary/${files.charter.charter_id}/attempts/1/evidence/fail.json`],
      behavioral_candidates: [{ schema_version: 'qbt-behavioral-candidate/v1', source: 'exploration',
        oracle: { description: 'Saved state remains current', source_ref: 'spec#save' },
        expected_behavior: 'Saved state remains current', observed_behavior: 'Saved state is stale',
        reproduction_steps: ['Save', 'Reopen'],
        evidence_refs: [`auxiliary/${files.charter.charter_id}/attempts/1/evidence/fail.json`],
        execution: { run_id: files.charter.run_id, unit_kind: 'auxiliary',
          unit_id: files.charter.charter_id, generation: 1,
          source_fingerprint: files.charter.source_fingerprint },
        scope: files.charter.scope, confirmation: 'candidate' }] }
    const terminalReceipt = { schema_version: 'qbt-auxiliary-terminal-receipt/v1',
      aux_id: result.aux_id, generation: 1, outcome: 'failed',
      canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)) }
    const attemptDir = join(files.runDir, 'auxiliary', result.aux_id, 'attempts', '1')
    await mkdir(attemptDir, { recursive: true })
    await writeFile(join(files.runDir, 'auxiliary', result.aux_id, 'result.json'),
      canonicalLeanJson(result))
    await writeFile(join(attemptDir, 'terminal_actor_receipt.json'),
      canonicalLeanJson(terminalReceipt))
    const record = await projectCharterDisposition({ runDir: files.runDir, result, terminalReceipt })
    expect(record).toMatchObject({ disposition: 'finding', planned_credit: false })
    await appendCharterDisposition(files.runDir, record)
    await appendCharterDisposition(files.runDir, record)
    expect(await readCharterJournal(files.runDir)).toEqual([record])
  })
  it('uses durable required priority instead of caller work claims', async () => {
    const files = await fixture('P0')
    const publishCharter = vi.fn(async () => ({ status: 'published' }))
    const tick = await runControlTick({ runDir: files.runDir,
      explorationDecision: decisionInput(files, { requiredWork: [{ unit_id: 'planned-A',
        priority: 'P2', runnable: true }] }), publishCharter })
    expect(tick.exploration_decision).toMatchObject({ state: 'blocked', reason: 'required_priority' })
    expect(publishCharter).not.toHaveBeenCalled()
  })
  it.each([1, 2])('admits complete v%s frozen planned authority', async (version) => {
    const files = await fixture('P2', version)
    const tick = await runControlTick({ runDir: files.runDir, explorationDecision: { charter_id: files.charter.charter_id },
      publishCharter: vi.fn(async () => ({ status: 'published' })) })
    expect(tick.exploration_decision).toMatchObject({ state: 'admitted' })
  })
  it.each([
    ['v1 missing frozen unit identity', 'P2', 1, { missingId: true }],
    ['v2 unknown priority', null, 2, {}],
  ])('fails closed for %s', async (_label, priority, version, options) => {
    const files = await fixture(priority, version, options)
    const tick = await runControlTick({ runDir: files.runDir, explorationDecision: { charter_id: files.charter.charter_id }, publishCharter: vi.fn() })
    expect(tick.exploration_decision).toMatchObject({ state: 'blocked', reason: 'required_priority_unknown' })
  })
  it('rejects shallow journal authority and arbitrary appended records', async () => {
    const files = await fixture()
    const result = { schema_version: 'qbt-auxiliary-result/v1', aux_id: files.charter.charter_id,
      generation: 1, outcome: 'passed', evidence_refs: ['evidence/pass.json'] }
    const terminalReceipt = { schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: result.aux_id,
      generation: 1, outcome: 'passed',
      canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)) }
    await expect(projectCharterDisposition({ runDir: files.runDir, result, terminalReceipt }))
      .rejects.toMatchObject({ code: 'CHARTER_JOURNAL_AUTHORITY_INVALID' })
    await expect(appendCharterDisposition(files.runDir, { schema_version: 'forged', record_id: 'forged',
      planned_credit: true })).rejects.toMatchObject({ code: 'CHARTER_JOURNAL_RECORD_INVALID' })
  })
})

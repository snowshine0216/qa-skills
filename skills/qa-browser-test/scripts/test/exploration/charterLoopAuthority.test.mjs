import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { runControlTick } from '../../lib/execution-control/controlTick.mjs'
import { projectCharterDisposition } from '../../lib/exploration/charterJournal.mjs'
import { actionBudgetReservationDigest } from '../../lib/run-reporting/usageTiming.mjs'
import { charter as charterFixture } from './fixtures/charterValidationFixtures.mjs'

const observation = { status: 'observed', metric: { kind: 'row_count', value: 4 },
  evidence_refs: ['evidence/four-row.json'], applicability: 'available', known_absence: false }
const json = (path, value) => writeFile(path, canonicalLeanJson(value))
async function fixture(priority = 'P2') {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-charter-loop-authority-'))
  const planDigest = '7'.repeat(64)
  const manifest = { coverage_contract_version: 3, plan_sha256: planDigest,
    units: [{ unit_id: 'planned-A', priority }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: planDigest, manifest_digest: manifestDigest, budgets: { exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: planDigest, manifest_digest: manifestDigest,
    bindings: [{ unit_id: 'planned-A', requires: [] }] }
  await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await json(join(runDir, 'coverage_v3_unit_journal.json'), { events: [] })
  await json(join(runDir, 'run.json'), { run_id: 'run-1' })
  await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  const charter = charterFixture({ run_id: 'run-1', base_plan_digest: planDigest,
    base_manifest_digest: manifestDigest })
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
    reservation_identity: { aux_id: charter.charter_id, generation: 1,
      reservation_digest: budget.reservation_digest } }
  await mkdir(join(runDir, 'exploration', 'charters'), { recursive: true })
  await mkdir(join(runDir, 'exploration', 'commits'), { recursive: true })
  await mkdir(join(runDir, 'exploration', 'action-budgets'), { recursive: true })
  await mkdir(join(runDir, 'auxiliary', charter.charter_id, 'attempts', '1'), { recursive: true })
  await json(join(runDir, 'exploration', 'charters', `${charter.charter_id}.json`), charter)
  await json(join(runDir, 'exploration', 'commits', `${charter.charter_id}.json`), pointer)
  await json(join(runDir, 'auxiliary', charter.charter_id, 'manifest.json'), auxiliary)
  await json(join(runDir, 'exploration', 'action-budgets', `${charter.charter_id}-1.json`), budget)
  const checkpoint = { schema_version: 'qbt-observation/v1', run_id: charter.run_id,
    unit_id: charter.charter_id, kind: 'auxiliary', generation: 1, sequence: 1,
    step_or_check_id: 'exploration', observation_kind: 'hypothesis',
    observed_at: '2026-09-24T00:00:00.000Z', summary: 'Four rows',
    source_fingerprint: charter.source_fingerprint, scope: charter.scope, ...observation }
  await appendControllerEvent(runDir, { schema_version: 'qbt-controller-event/v1',
    type: 'checkpoint', identity: `${charter.run_id}:${charter.charter_id}:1:1`,
    checkpoint_digest: sha256Bytes(canonicalLeanJson(checkpoint)), ...checkpoint })
  await json(join(runDir, 'auxiliary', charter.charter_id, 'attempts', '1',
    'checkpoint_receipt.json'), { schema_version: 'qbt-checkpoint-receipt/v1', generation: 1,
    highest_contiguous_sequence: 1, event_cursor: 1, rejected_sequences: [] })
  return { runDir, charter, auxiliary, pointer, budget }
}

describe('charter loop durable authority', () => {
  it.each([
    ['wrong schema', (pointer) => ({ ...pointer, schema_version: 'forged' })],
    ['missing reservation', (pointer) => ({ ...pointer, reservation_identity: undefined })],
  ])('rejects %s pointer before decision', async (_label, mutate) => {
    const files = await fixture()
    await json(join(files.runDir, 'exploration', 'commits', `${files.charter.charter_id}.json`),
      mutate(files.pointer))
    const tick = await runControlTick({ runDir: files.runDir,
      explorationDecision: { charter_id: files.charter.charter_id }, publishCharter: vi.fn() })
    expect(tick.exploration_decision).toEqual({ state: 'blocked',
      reason: 'durable_authority_unavailable' })
  })

  it('ignores a foreign checkpoint appended beyond the receipt cursor', async () => {
    const files = await fixture()
    const foreign = { schema_version: 'qbt-observation/v1', run_id: 'foreign',
      unit_id: files.charter.charter_id, kind: 'auxiliary', generation: 1, sequence: 1,
      step_or_check_id: 'foreign', observation_kind: 'hypothesis',
      observed_at: '2026-09-24T00:01:00.000Z', summary: 'Foreign',
      source_fingerprint: 'f'.repeat(64), scope: { account: 'foreign' },
      status: 'unknown', evidence_refs: ['evidence/foreign.json'],
      applicability: 'available', known_absence: false }
    await appendControllerEvent(files.runDir, { schema_version: 'qbt-controller-event/v1',
      type: 'checkpoint', identity: `foreign:${files.charter.charter_id}:1:1`,
      checkpoint_digest: sha256Bytes(canonicalLeanJson(foreign)), ...foreign })
    const tick = await runControlTick({ runDir: files.runDir,
      explorationDecision: { charter_id: files.charter.charter_id },
      publishCharter: vi.fn(async () => ({ status: 'published' })) })
    expect(tick.exploration_decision).toMatchObject({ state: 'admitted',
      next_action: { id: 'load-eleven-rows' } })
  })

  it('rejects passed journal outcome without the exact frozen oracle', async () => {
    const files = await fixture()
    const result = { schema_version: 'qbt-auxiliary-result/v1', run_id: files.charter.run_id,
      aux_id: files.charter.charter_id, generation: 1,
      proposal_digest: files.charter.proposal_digest,
      source_fingerprint: files.charter.source_fingerprint, scope: files.charter.scope,
      reset_epoch: files.charter.reset_epoch, outcome: 'passed', evidence_refs: ['evidence/pass.json'] }
    const receipt = { schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: result.aux_id,
      generation: 1, outcome: 'passed',
      canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)) }
    await json(join(files.runDir, 'auxiliary', result.aux_id, 'result.json'), result)
    await json(join(files.runDir, 'auxiliary', result.aux_id, 'attempts', '1',
      'terminal_actor_receipt.json'), receipt)
    await expect(projectCharterDisposition({ runDir: files.runDir, result,
      terminalReceipt: receipt })).rejects.toMatchObject({ code: 'CHARTER_JOURNAL_AUTHORITY_INVALID' })
  })

  it.each([
    ['missing budget', async (files) => rm(join(files.runDir, 'exploration', 'action-budgets',
      `${files.charter.charter_id}-1.json`))],
    ['wrong reservation digest', async (files) => json(join(files.runDir, 'exploration', 'commits',
      `${files.charter.charter_id}.json`), { ...files.pointer, reservation_identity: {
      ...files.pointer.reservation_identity, reservation_digest: 'f'.repeat(64) } })],
  ])('rejects %s before followup admission', async (_label, mutate) => {
    const files = await fixture()
    await mutate(files)
    const tick = await runControlTick({ runDir: files.runDir,
      explorationDecision: { charter_id: files.charter.charter_id }, publishCharter: vi.fn() })
    expect(tick.exploration_decision).toEqual({ state: 'blocked',
      reason: 'durable_authority_unavailable' })
  })

  it('fails closed when frozen required-work priority is missing', async () => {
    const files = await fixture(null)
    const tick = await runControlTick({ runDir: files.runDir,
      explorationDecision: { charter_id: files.charter.charter_id }, publishCharter: vi.fn() })
    expect(tick.exploration_decision).toMatchObject({ state: 'blocked',
      reason: 'required_priority_unknown' })
  })

  it('does not count active readiness work as the exploration lane', async () => {
    const files = await fixture()
    const readinessId = `aux-${'e'.repeat(64)}`
    await mkdir(join(files.runDir, 'auxiliary', readinessId), { recursive: true })
    await json(join(files.runDir, 'auxiliary', readinessId, 'manifest.json'), {
      schema_version: 'qbt-auxiliary/v1', aux_id: readinessId, subtype: 'readiness' })
    await writeFile(join(files.runDir, 'events.jsonl'), canonicalLeanJson({ kind: 'object_start',
      unit_kind: 'auxiliary', object_name: readinessId, attempt: 1 }))
    const tick = await runControlTick({ runDir: files.runDir,
      explorationDecision: { charter_id: files.charter.charter_id },
      publishCharter: vi.fn(async () => ({ status: 'published' })) })
    expect(tick.exploration_decision).toMatchObject({ state: 'admitted' })
  })

  it('ignores caller lease budget evidence and parent authority claims', async () => {
    const files = await fixture()
    const publishCharter = vi.fn(async () => ({ status: 'published' }))
    const tick = await runControlTick({ runDir: files.runDir, explorationDecision: {
      charter_id: files.charter.charter_id, charter: { ...files.charter,
        fixture_lease: { lease_id: 'forged' } }, parentPlannedIds: ['foreign'],
      currentLease: { lease_id: 'forged' }, requiredWork: null,
      plannedActiveSeconds: null, spentSeconds: 9_999, outstandingReservedSeconds: 9_999,
    }, publishCharter })
    expect(tick.exploration_decision).toMatchObject({ state: 'admitted',
      next_action: { id: 'load-eleven-rows' } })
    expect(publishCharter).toHaveBeenCalledWith(expect.objectContaining({
      parentPlannedIds: ['planned-A'], resolvedLeaseAuthority: expect.objectContaining({
        fixtureLease: files.charter.fixture_lease }) }))
  })
})

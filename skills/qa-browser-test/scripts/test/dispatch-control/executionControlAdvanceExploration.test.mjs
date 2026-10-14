import { mkdir, mkdtemp, readFile, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { advanceExecutionControl } from '../../lib/dispatch-control/executionControlAdvance.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { runControlTick } from '../../lib/execution-control/controlTick.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { commitPlannedActiveReceipt, freezePlannedResult, readExactTerminalEvent } from '../../lib/unit-commit/plannedActiveReceipt.mjs'
import { readDurableExplorationBudget } from '../../lib/exploration/charterRepository.mjs'
import { publishExplorationCharter } from '../../lib/exploration/charterPublication.mjs'
import { assignExplorationLease } from '../../lib/exploration/leaseAuthority.mjs'
import { assertParentDecisionSources, listPendingParentDecisions, submitExplorationDecision } from '../../lib/exploration/parentDecisionRepository.mjs'
import { charter as charterFixture } from '../exploration/fixtures/charterValidationFixtures.mjs'
const writeJson = async (path, value) => { await mkdir(dirname(path), { recursive: true }); await writeFile(path, canonicalLeanJson(value)) }
async function fixture(priority = 'P2') {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-exploration-advance-'))
  const scope = { environment_build: 'build-17', surface: 'Library-Dossier', fixture_id: 'dossier-save', account: 'mstr1', prerequisite_ids: ['fixture-7'] }
  const requirement = { prerequisite_id: 'fixture-7', scope, reset_epoch: 3, lease_requirements: { account: 'mstr1' } }
  const manifest = { coverage_contract_version: 3, plan_sha256: '7'.repeat(64),
    units: [{ unit_id: 'planned-A', priority, initial_status: 'pending', requires: [requirement] }] }
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: manifest.plan_sha256, manifest_digest: sha256Bytes(canonicalLeanJson(manifest)),
    budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest,
    bindings: [{ unit_id: 'planned-A', requires: [requirement] }] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest); await writeJson(join(runDir, 'run.json'), { run_id: policy.run_id })
  const committed = await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  const leaseRef = 'evidence/lease.json'; await writeJson(join(runDir, leaseRef), { owner: 'qa' })
  const leaseBytes = await readFile(join(runDir, leaseRef))
  const leaseRequest = { schema_version: 'qbt-exploration-lease-request/v1', run_id: policy.run_id,
    policy_digest: committed.policy_digest, parent_planned_ids: ['planned-A'],
    prerequisite_ids: ['fixture-7'], scope, reset_epoch: 3, fixture_id: 'dossier-save',
    account: 'mstr1', evidence: { ref: leaseRef, sha256: sha256Bytes(leaseBytes) } }
  const lease = await assignExplorationLease({ runDir, request: leaseRequest })
  const fixtureLease = { lease_id: lease.lease_id, fixture_id: 'dossier-save', account: 'mstr1', reset_epoch: 3 }, source = { ref: 'evidence/risk.md', sha256: sha256Bytes('risk\n') }, oracleSource = { ref: 'evidence/oracle.md', sha256: sha256Bytes('oracle\n') }
  await writeFile(join(runDir, source.ref), 'risk\n'); await writeFile(join(runDir, oracleSource.ref), 'oracle\n')
  const charter = charterFixture({ charter_id: undefined, proposal_digest: undefined, source_fingerprint: undefined,
    generation: undefined, run_id: policy.run_id, base_plan_digest: policy.plan_digest, base_manifest_digest: policy.manifest_digest,
    scope, reset_epoch: 3, prerequisite_ids: ['fixture-7'], fixture_lease: fixtureLease,
    risk: { ...charterFixture().risk, source_ref: source.ref, source_sha256: source.sha256 },
    oracle: { ...charterFixture().oracle, source_ref: oracleSource.ref } })
  const decision = { schema_version: 'qbt-exploration-parent-decision/v1', run_id: policy.run_id,
    policy_digest: committed.policy_digest, kind: 'seed', parent_planned_ids: ['planned-A'],
    lease_assignment_digest: lease.receipt_digest, rationale: 'Probe save and reopen risk',
    source, oracle_source: oracleSource, charter }
  return { runDir, decision }
}
async function acceptedCheckpoint(files, auxId) {
  const charter = JSON.parse(await readFile(join(files.runDir, 'exploration', 'charters', `${auxId}.json`), 'utf8'))
  await appendControllerEvent(files.runDir, { type: 'prerequisite_ready', successful: true, state: 'ready',
    prerequisite_id: 'fixture-7', scope: charter.scope, reset_epoch: 3,
    policy_fingerprint: charter.base_manifest_digest })
  const checkpoint = { schema_version: 'qbt-observation/v1', run_id: 'run-1', unit_id: auxId,
    kind: 'auxiliary', generation: 1, sequence: 1, step_or_check_id: 'exploration', observation_kind: 'hypothesis',
    observed_at: '2026-09-24T06:01:00.000Z', summary: 'Four-row result observed',
    source_fingerprint: charter.source_fingerprint, scope: charter.scope, status: 'observed',
    metric: { kind: 'row_count', value: 4 }, evidence_refs: ['evidence/four-row.json'],
    applicability: 'available', known_absence: false }
  const checkpointDigest = sha256Bytes(canonicalLeanJson(checkpoint))
  await appendControllerEvent(files.runDir, { type: 'checkpoint', identity: `run-1:${auxId}:1:1`, checkpoint_digest: checkpointDigest, ...checkpoint })
  await writeJson(join(files.runDir, 'auxiliary', auxId, 'attempts', '1',
    'checkpoint_receipt.json'), { schema_version: 'qbt-checkpoint-receipt/v1', generation: 1, highest_contiguous_sequence: 1, event_cursor: 2, rejected_sequences: [] })
  return checkpointDigest
}
async function commitPlanned(files, generation, seconds) { const result = { scenario_id: 'planned-A', status: 'pass', steps_total: 1, steps_pass: 1, started_at: '2026-09-24T00:00:00.000Z', completed_at: new Date(Date.parse('2026-09-24T00:00:00.000Z') + seconds * 1000).toISOString() }
  const frozen = await freezePlannedResult({ runDir: files.runDir, kind: 'scenario', unitId: 'planned-A', generation, result }); await appendEvent(files.runDir, { kind: 'scenario_end', stage: 'execution', attempt: generation, id: 'planned-A', scenario_id: 'planned-A', status: 'pass', timestamp: result.completed_at, canonical_result_sha256: frozen.resultDigest })
  const event = await readExactTerminalEvent({ runDir: files.runDir, kind: 'scenario', unitId: 'planned-A', generation, resultDigest: frozen.resultDigest }); await commitPlannedActiveReceipt({ runDir: files.runDir, kind: 'scenario', unitId: 'planned-A', generation, frozenResult: result, resultDigest: frozen.resultDigest, terminalEvent: event, meta: {} })
}
describe('public execution-control exploration advance', () => {
  it('gives the tick its active claim and production charter publisher', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-exploration-advance-'))
    await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'run-1' }))
    const controlTick = vi.fn(async (input) => {
      expect(input.dispatchAdvanceClaim).toMatchObject({ kind: 'dispatch-advance-claim' })
      expect(input.publishCharter).toEqual(expect.any(Function))
      return { schema_version: 'qbt-control-tick/v1', active: [], decisions: [],
        termination_required: [], liveness_warnings: [], auxiliary_requests: [] }
    })
    await expect(advanceExecutionControl({ runDir, controlTick,
      observedAt: '2026-09-24T06:00:00.000Z' })).resolves.toMatchObject({ work_ready: [] })
    expect(controlTick).toHaveBeenCalledOnce()
  })
  it('publishes and re-emits one unbooked full envelope through public advance', async () => {
    const files = await fixture()
    const before = await readFile(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')
    const submitted = await submitExplorationDecision({ runDir: files.runDir,
      decision: files.decision })
    const first = await advanceExecutionControl({ runDir: files.runDir,
      observedAt: '2026-09-24T06:00:00.000Z' })
    const second = await advanceExecutionControl({ runDir: files.runDir,
      observedAt: '2026-09-24T06:00:01.000Z' })
    expect(first.exploration_decision).toMatchObject({ state: 'admitted' })
    expect(first.work_ready).toEqual([expect.objectContaining({ generation: 1,
      dispatch_request: expect.any(Object) })])
    expect(second.work_ready).toEqual([expect.objectContaining({ aux_id: first.work_ready[0].aux_id,
      generation: 1, request_id: first.work_ready[0].request_id })])
    const receiptPath = join(files.runDir, 'exploration', 'parent_decisions', 'receipts',
      `${submitted.decision_id}.json`)
    const receipt = await readFile(receiptPath, 'utf8'); await advanceExecutionControl({ runDir: files.runDir })
    expect(await readFile(receiptPath, 'utf8')).toBe(receipt)
    const assertSources = (await import('../../lib/exploration/publicationAdmission.mjs')).assertPublishedParentDecisionSources
    const charterPath = join(files.runDir, 'exploration', 'charters', `${first.work_ready[0].aux_id}.json`)
    const charter = JSON.parse(await readFile(charterPath, 'utf8'))
    await writeJson(charterPath, { ...charter, allowed_actions: [] })
    await expect(assertSources({ runDir: files.runDir, auxId: first.work_ready[0].aux_id }))
      .rejects.toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_RECEIPT_INVALID' })
    expect(await readFile(join(files.runDir, 'coverage_execution_manifest.json'), 'utf8')).toBe(before)
  })
  it('repairs a pointer-first crash and holds work until seed sources are restored', async () => {
    const files = await fixture()
    const submitted = await submitExplorationDecision({ runDir: files.runDir,
      decision: files.decision })
    const crash = new Error('TEST_AFTER_POINTER')
    await expect(advanceExecutionControl({ runDir: files.runDir,
      publishCharter: (input) => publishExplorationCharter({ ...input,
        _afterPointer: () => { throw crash } }) })).rejects.toBe(crash)
    await unlink(join(files.runDir, files.decision.source.ref))
    await expect(advanceExecutionControl({ runDir: files.runDir })).rejects
      .toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_SOURCE_INVALID' })
    expect(await listPendingParentDecisions(files.runDir)).toEqual([])
    await writeFile(join(files.runDir, files.decision.source.ref), 'risk\n')
    const repaired = await advanceExecutionControl({ runDir: files.runDir })
    expect(repaired.work_ready).toEqual([expect.objectContaining({
      request_id: `parent-${submitted.decision_id}`, generation: 1 })])
  })
  it.each(['_afterControlTick', '_afterAuxiliaryPrepared'])(
    're-emits after a %s crash before work_ready', async (hook) => {
      const files = await fixture()
      await submitExplorationDecision({ runDir: files.runDir, decision: files.decision })
      const crash = new Error(`TEST_${hook}`)
      await expect(advanceExecutionControl({ runDir: files.runDir,
        [hook]: () => { throw crash } })).rejects.toBe(crash)
      const replay = await advanceExecutionControl({ runDir: files.runDir })
      expect(replay.work_ready).toEqual([expect.objectContaining({
        request_id: expect.stringMatching(/^parent-/), generation: 1 })])
    })
  it.each(['valid', 'forged-checkpoint', 'altered-rationale', 'removed-charter',
    'corrupt-auxiliary'])('binds follow-up decision authority (%s)', async (mode) => {
      const files = await fixture()
      await submitExplorationDecision({ runDir: files.runDir, decision: files.decision })
      const seed = await advanceExecutionControl({ runDir: files.runDir })
      const priorId = seed.work_ready[0].aux_id
      const accepted = await acceptedCheckpoint(files, priorId)
      const followup = { schema_version: files.decision.schema_version, run_id: 'run-1',
        policy_digest: files.decision.policy_digest, kind: 'followup',
        parent_planned_ids: ['planned-A'],
        lease_assignment_digest: files.decision.lease_assignment_digest,
        rationale: mode === 'altered-rationale' ? 'altered' : 'weak_oracle_held',
        prior_charter_id: priorId,
        checkpoint_digest: mode === 'forged-checkpoint' ? 'b'.repeat(64) : accepted,
        selected_action_id: 'load-eleven-rows' }
      const submitted = await submitExplorationDecision({ runDir: files.runDir,
        decision: followup })
      const publishCharter = vi.fn(async () => ({ status: 'published',
        aux_id: `aux-${'c'.repeat(64)}`, generation: 1,
        pointer: { reservation_identity: { reservation_digest: 'd'.repeat(64) } } }))
      const tick = await runControlTick({ runDir: files.runDir, publishCharter })
      if (['forged-checkpoint', 'altered-rationale'].includes(mode)) {
        expect(tick.exploration_decision).toMatchObject({ state: 'rejected',
          decision_id: submitted.decision_id, reason: mode === 'forged-checkpoint'
            ? 'durable_authority_unavailable' : 'EXPLORATION_PARENT_DECISION_RATIONALE_INVALID' })
        expect(publishCharter).not.toHaveBeenCalled()
      } else {
        expect(tick.exploration_decision).toMatchObject({ state: 'admitted',
          decision_id: submitted.decision_id })
        expect(publishCharter).toHaveBeenCalledWith(expect.objectContaining({
          next_action: expect.objectContaining({ id: 'load-eleven-rows' }),
          charter: expect.objectContaining({ depth: 1, followup_count: 1 }) }))
        if (mode !== 'valid') {
          const path = mode === 'removed-charter' ? join(files.runDir, 'exploration', 'charters', `${priorId}.json`) : join(files.runDir, 'auxiliary', priorId, 'manifest.json')
          if (mode === 'removed-charter') await unlink(path); else await writeJson(path, {})
          await expect(assertParentDecisionSources({ runDir: files.runDir,
            decision: submitted.decision, charter: publishCharter.mock.calls[0][0].charter }))
            .rejects.toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_LINEAGE_INVALID' })
        }
      }
    })
  it('keeps a P0-held seed pending and publishes it after durable release', async () => {
    const files = await fixture('P0')
    await submitExplorationDecision({ runDir: files.runDir, decision: files.decision })
    const held = await advanceExecutionControl({ runDir: files.runDir })
    expect(held.exploration_decision).toMatchObject({ state: 'blocked',
      reason: 'EXPLORATION_REQUIRED_PRIORITY' })
    expect(await listPendingParentDecisions(files.runDir)).toHaveLength(1)
    await writeJson(join(files.runDir, 'coverage_v3_unit_journal.json'), {
      events: [{ unit_id: 'planned-A', status: 'pass' }] })
    const released = await advanceExecutionControl({ runDir: files.runDir })
    expect(released.exploration_decision).toMatchObject({ state: 'admitted' })
    expect(released.work_ready).toHaveLength(1)
  })
  it('uses cumulative immutable retry timing when root usage is overwritten', async () => {
    const files = await fixture(); await commitPlanned(files, 1, 3_000); await commitPlanned(files, 2, 1_000)
    await Promise.all([writeJson(join(files.runDir, 'scenarios', 'planned-A', 'usage.json'), { timing_source: 'executor_span', duration_ms: 1_000_000 }), writeJson(join(files.runDir, 'scenarios', 'planned-A', 'result.json'), { status: 'pass' })])
    await unlink(join(files.runDir, 'scenarios', 'planned-A', 'attempts', '2', 'planned_active_receipt.json'))
    await expect(readDurableExplorationBudget(files.runDir)).resolves.toMatchObject({ plannedActiveSeconds: 4_000 })
  })
})

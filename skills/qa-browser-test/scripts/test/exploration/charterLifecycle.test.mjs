import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { prepareAuxiliaryCli, markAuxiliaryDispatchedCli } from '../../lib/execution-control/auxiliaryCli.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { readActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { assignExplorationLease } from '../../lib/exploration/leaseAuthority.mjs'
import { charter as charterFixture, sha } from './fixtures/charterValidationFixtures.mjs'
import { publishParentDecisionFixture,
  runTerminalLifecycle } from './fixtures/charterTerminalLifecycleFixture.mjs'
const writeJson = (path, value) => writeFile(path, canonicalLeanJson(value))
async function priorityStatus(runDir, version, status) {
  if (version === 1) return writeJson(join(runDir, 'task.json'), { run_id: 'run-1', scenarios: [{ id: 'planned-A', priority: 'P1', status }] })
  if (version === 2) {
    await mkdir(join(runDir, 'scenarios', 'planned-A'), { recursive: true })
    return writeJson(join(runDir, 'scenarios', 'planned-A', 'check_journal.json'), [{ check_id: 'check-1', status }]) }
  return writeJson(join(runDir, 'coverage_v3_unit_journal.json'), { events: [{ unit_id: 'planned-A', status }], paused: false })
}
async function fixture(priority = 'P2', version = 3, initialStatus = 'pending') {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-charter-lifecycle-'))
  const scope = { ...charterFixture().scope, fixture_id: 'dossier-save' }
  const requirement = { prerequisite_id: 'fixture-7', scope, reset_epoch: 3, lease_requirements: { account: 'mstr1' } }
  const publicationInitial = priority === 'P1' ? 'pending' : initialStatus
  const unit = version === 2
    ? { id: 'planned-A', source_scenario_id: 'planned-A', initial_status: publicationInitial, requires: [requirement] }
    : { unit_id: 'planned-A', priority, initial_status: publicationInitial, requires: [requirement] }
  const manifest = { coverage_contract_version: version, plan_sha256: sha('7'), ...(version === 2
    ? { execution_units: [unit], source_scenarios: [{ id: 'planned-A', priority }], checks: [
      { check_id: 'check-1', unit_id: 'planned-A', initial_status: 'pending' }] } : { units: [unit] }) }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce', plan_digest: manifest.plan_sha256, manifest_digest: manifestDigest, budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest, bindings: [{ unit_id: 'planned-A', requires: [requirement] }] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(join(runDir, 'run.json'), { run_id: policy.run_id, pw_session_name: 'session-1' })
  await writeJson(join(runDir, 'task.json'), { run_id: policy.run_id, scenarios: [{ id: 'planned-A', priority, status: initialStatus }] })
  const committed = await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  const evidenceRef = 'evidence/lease.json'
  await mkdir(join(runDir, 'evidence'), { recursive: true })
  await writeFile(join(runDir, evidenceRef), '{"operator":"qa-owner"}\n')
  const evidence = await readFile(join(runDir, evidenceRef))
  const assigned = await assignExplorationLease({ runDir, request: { schema_version: 'qbt-exploration-lease-request/v1', run_id: policy.run_id,
    policy_digest: committed.policy_digest, parent_planned_ids: ['planned-A'],
    prerequisite_ids: ['fixture-7'], scope, reset_epoch: 3, fixture_id: 'dossier-save',
    account: 'mstr1', evidence: { ref: evidenceRef, sha256: sha256Bytes(evidence) } } })
  if (priority === 'P1') await priorityStatus(runDir, version, 'pass')
  const fixtureLease = { lease_id: assigned.lease_id, fixture_id: 'dossier-save', account: 'mstr1', reset_epoch: 3 }
  const charter = charterFixture({ charter_id: undefined, proposal_digest: undefined, source_fingerprint: undefined,
    generation: undefined, run_id: policy.run_id, base_plan_digest: policy.plan_digest, base_manifest_digest: policy.manifest_digest,
    scope, fixture_lease: fixtureLease })
  const plannedBefore = await readFile(join(runDir, 'coverage_execution_manifest.json'), 'utf8')
  const published = await publishParentDecisionFixture({ runDir, charter, parentPlannedIds: ['planned-A'], leaseAssignmentDigest: assigned.receipt_digest })
  if (priority === 'P1') await priorityStatus(runDir, version, initialStatus)
  const auxiliaryFile = join(runDir, 'auxiliary', published.aux_id, 'manifest.json')
  const owner = join(runDir, 'owner')
  await mkdir(owner, { recursive: true })
  const prepared = await prepareAuxiliaryCli({ runDir, auxiliaryFile, sessionOwnerDir: owner })
  const mark = (overrides = {}) => markAuxiliaryDispatchedCli({ runDir, auxId: published.aux_id,
    attempt: 1, subagent: 'qa-scenario-executor', manifestPath: prepared.manifest_path,
    session: 'session-1', sessionOwnerDir: owner,
    ...overrides })
  return { runDir, scope, requirement, published, prepared, owner, mark, plannedBefore }
}
describe('exploration charter lifecycle', () => {
  it('roundtrips charter dispatch checkpoint commit and termination without scenario identity', async () => {
    const result = await runTerminalLifecycle()
    expect(result).toMatchObject({ crash: 'TEST_AFTER_TERMINAL',
      resumed: { status: 'already_committed' }, replay: { status: 'already_committed' },
      budget: { status: 'settled' }, journalCalls: 1 })
  })
  it('books pointer-authorized exploration only after reservation and rechecks blocker lease priority', async () => {
    for (const version of [1, 2, 3]) {
      const priority = await fixture('P1', version)
      await expect(priority.mark()).rejects.toMatchObject({ code: 'EXPLORATION_REQUIRED_PRIORITY' })
      expect(await readStageDispatches(priority.runDir, 'execution')).toEqual([])
    }
    const lease = await fixture()
    const dispatchManifest = JSON.parse(await readFile(lease.prepared.manifest_path, 'utf8'))
    dispatchManifest.requests[0].account = 'wrong-account'
    await writeJson(lease.prepared.manifest_path, dispatchManifest)
    await expect(lease.mark()).rejects.toThrow('AUXILIARY_LEASE_AUTHORITY_MISSING')
    expect(await readStageDispatches(lease.runDir, 'execution')).toEqual([])
    const blocker = await fixture()
    await appendControllerEvent(blocker.runDir, { observation_kind: 'prerequisite_failure',
      run_id: 'run-1', unit_id: 'planned-A', evidence_refs: ['evidence/blocker.json'],
      blocker_candidate: { prerequisite_id: 'fixture-7', scope: blocker.scope,
        reset_epoch: 3, cause_class: 'fixture' } })
    await expect(blocker.mark()).rejects.toMatchObject({ code: 'PREREQUISITE_HELD' })
    expect(await readStageDispatches(blocker.runDir, 'execution')).toEqual([])
    const success = await fixture()
    const crash = new Error('crash after stage row')
    await expect(success.mark({ _afterStageDispatch: () => { throw crash } })).rejects.toBe(crash)
    expect(await readStageDispatches(success.runDir, 'execution')).toHaveLength(1)
    expect(await readActionBudget(success.runDir, success.published.aux_id, 1))
      .toMatchObject({ browser_binding_state: 'unbound' })
    expect(await readFile(join(success.runDir, 'events.jsonl'), 'utf8').catch(() => ''))
      .not.toContain('object_start')
    const changedOwner = join(success.runDir, 'changed-owner')
    await mkdir(changedOwner, { recursive: true })
    await expect(success.mark({ session: 'session-2', sessionOwnerDir: changedOwner }))
      .rejects.toMatchObject({ code: 'STAGE_DISPATCH_CONFLICT' })
    const originalManifest = JSON.parse(await readFile(success.prepared.manifest_path, 'utf8'))
    const changedAccount = structuredClone(originalManifest)
    changedAccount.requests[0].account = 'changed-account'
    await writeJson(success.prepared.manifest_path, changedAccount)
    await expect(success.mark()).rejects.toThrow('AUXILIARY_LEASE_AUTHORITY_MISSING')
    await writeJson(success.prepared.manifest_path, originalManifest)
    await expect(success.mark()).resolves.toMatchObject({ status: 'dispatched', generation: 1 })
    const budget = await readActionBudget(success.runDir, success.published.aux_id, 1)
    expect(budget).toMatchObject({ browser_binding_state: 'bound', browser_authority: {
      session: 'session-1', session_owner_dir: success.owner } })
    const events = (await readFile(join(success.runDir, 'events.jsonl'), 'utf8'))
      .trim().split('\n').map(JSON.parse)
    expect(events.filter((event) => event.kind === 'object_start')).toHaveLength(1)
    expect(events.find((event) => event.kind === 'object_start'))
      .toMatchObject({ unit_kind: 'auxiliary', object_name: success.published.aux_id })
    expect(await readFile(join(success.runDir, 'coverage_execution_manifest.json'), 'utf8'))
      .toBe(success.plannedBefore)
  })

  it('uses current v1 results, v2 check journals, and v3 unit journal for priority', async () => {
    const v1 = await fixture('P1', 1)
    await mkdir(join(v1.runDir, 'scenarios', 'planned-A'), { recursive: true })
    await writeJson(join(v1.runDir, 'scenarios', 'planned-A', 'result.json'), { status: 'pass' })
    await expect(v1.mark()).resolves.toMatchObject({ status: 'dispatched' })
    const v2 = await fixture('P1', 2)
    await mkdir(join(v2.runDir, 'scenarios', 'planned-A'), { recursive: true })
    await writeJson(join(v2.runDir, 'scenarios', 'planned-A', 'check_journal.json'), [
      { check_id: 'check-1', status: 'pass' },
    ])
    await expect(v2.mark()).resolves.toMatchObject({ status: 'dispatched' })
    const v3 = await fixture('P1', 3)
    await writeJson(join(v3.runDir, 'coverage_v3_unit_journal.json'), {
      events: [{ unit_id: 'planned-A', status: 'pass' }], paused: false })
    await expect(v3.mark()).resolves.toMatchObject({ status: 'dispatched' })
  })
  it('holds ready and runnable required work and fails closed on missing v1 source', async () => {
    for (const status of ['ready', 'runnable']) {
      const files = await fixture('P1', 3, status)
      await expect(files.mark()).rejects.toMatchObject({ code: 'EXPLORATION_REQUIRED_PRIORITY' })
    }
    const missing = await fixture('P2', 1)
    await rm(join(missing.runDir, 'task.json'))
    await expect(missing.mark()).rejects.toMatchObject({
      code: 'EXPLORATION_PRIORITY_AUTHORITY_INVALID',
    })
  })
  it('rejects unknown priority and resolves browser identity before the stage row', async () => {
    await expect(fixture(null, 3)).rejects.toMatchObject({
      code: 'EXPLORATION_PRIORITY_AUTHORITY_INVALID',
    })
    const derived = await fixture()
    await expect(derived.mark({ session: undefined, sessionOwnerDir: undefined }))
      .resolves.toMatchObject({ status: 'dispatched' })
    expect((await readStageDispatches(derived.runDir, 'execution'))[0]).toMatchObject({
      session: 'session-1', session_owner_dir: derived.owner,
      lease_binding: { account: 'mstr1', session: 'session-1',
        session_owner_dir: derived.owner },
    })
  })

  it('rejects missing pointer and a second active exploration lane', async () => {
    const missing = await fixture()
    await rm(join(missing.runDir, 'exploration', 'commits', `${missing.published.aux_id}.json`))
    await expect(missing.mark()).rejects.toMatchObject({ code: 'AUXILIARY_IDENTITY_UNKNOWN' })
    expect(await readStageDispatches(missing.runDir, 'execution')).toEqual([])

    const lane = await fixture()
    const other = `aux-${'f'.repeat(64)}`
    await mkdir(join(lane.runDir, 'exploration', 'commits'), { recursive: true })
    await writeJson(join(lane.runDir, 'exploration', 'commits', `${other}.json`), {
      schema_version: 'qbt-exploration-commit/v1', aux_id: other,
      reservation_identity: { aux_id: other, generation: 1 } })
    await mkdir(join(lane.runDir, 'dispatch'), { recursive: true })
    await writeJson(join(lane.runDir, 'dispatch', 'stage_pool_requests.json'), [{ stage: 'execution',
      unit_kind: 'auxiliary', unit_id: other, generation: 1 }])
    await writeFile(join(lane.runDir, 'events.jsonl'), `${JSON.stringify({ kind: 'object_end',
      unit_kind: 'auxiliary', object_name: other, attempt: 1 })}\n`)
    await expect(lane.mark()).rejects.toMatchObject({ code: 'EXPLORATION_LANE_BUSY' })
  })

  it('resumes after binding the budget but before writing start events', async () => {
    const files = await fixture()
    const crash = new Error('crash after budget bind')
    await expect(files.mark({ _afterBudgetBind: () => { throw crash } })).rejects.toBe(crash)
    expect(await readActionBudget(files.runDir, files.published.aux_id, 1))
      .toMatchObject({ browser_binding_state: 'bound' })
    expect(await readFile(join(files.runDir, 'events.jsonl'), 'utf8').catch(() => ''))
      .not.toContain('object_start')

    await expect(files.mark()).resolves.toMatchObject({ status: 'dispatched' })
    expect(await readStageDispatches(files.runDir, 'execution')).toHaveLength(1)
    const events = (await readFile(join(files.runDir, 'events.jsonl'), 'utf8'))
      .trim().split('\n').map(JSON.parse)
    expect(events.filter((event) => event.kind === 'object_start')).toHaveLength(1)
  })
})

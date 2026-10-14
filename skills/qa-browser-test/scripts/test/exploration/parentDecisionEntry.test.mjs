import { mkdir, mkdtemp, readFile, readdir, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { assignExplorationLease } from '../../lib/exploration/leaseAuthority.mjs'
import { parseArgs } from '../../lib/pipeline/cliArgs.mjs'
import { dispatchDirectVerb } from '../../lib/pipeline/directVerbs.mjs'
import { charter as charterFixture } from './fixtures/charterValidationFixtures.mjs'
const writeJson = (path, value) => writeFile(path, canonicalLeanJson(value))
const repository = () => import('../../lib/exploration/parentDecisionRepository.mjs')
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-parent-decision-'))
  const scope = { environment_build: 'build-17', surface: 'Library-Dossier', fixture_id: 'dossier-save',
    account: 'mstr1', prerequisite_ids: ['fixture-7'] }
  const requirement = { prerequisite_id: 'fixture-7', scope, reset_epoch: 3,
    lease_requirements: { account: 'mstr1' } }
  const manifest = { coverage_contract_version: 3, plan_sha256: '7'.repeat(64),
    units: [{ unit_id: 'planned-A', priority: 'P2', requires: [requirement] }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: manifest.plan_sha256, manifest_digest: manifestDigest,
    budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: policy.plan_digest,
    manifest_digest: policy.manifest_digest, bindings: [{ unit_id: 'planned-A', requires: [requirement] }] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(join(runDir, 'run.json'), { run_id: policy.run_id })
  const pointer = await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  await mkdir(join(runDir, 'evidence'), { recursive: true })
  const evidence = { ref: 'evidence/lease.json', sha256: sha256Bytes('{"lease":true}\n') }
  await writeFile(join(runDir, evidence.ref), '{"lease":true}\n')
  const request = { schema_version: 'qbt-exploration-lease-request/v1', run_id: policy.run_id,
    policy_digest: pointer.policy_digest, parent_planned_ids: ['planned-A'],
    prerequisite_ids: ['fixture-7'], scope, reset_epoch: 3, fixture_id: 'dossier-save',
    account: 'mstr1', evidence }
  const assigned = await assignExplorationLease({ runDir, request })
  const source = { ref: 'evidence/risk.md', sha256: sha256Bytes('risk\n') }
  const oracleSource = { ref: 'evidence/oracle.md', sha256: sha256Bytes('oracle\n') }
  await Promise.all([writeFile(join(runDir, source.ref), 'risk\n'),
    writeFile(join(runDir, oracleSource.ref), 'oracle\n')])
  const fixtureLease = { lease_id: assigned.lease_id, fixture_id: request.fixture_id,
    account: request.account, reset_epoch: request.reset_epoch }
  const charter = charterFixture({ charter_id: undefined, proposal_digest: undefined,
    source_fingerprint: undefined, generation: undefined, run_id: policy.run_id,
    base_plan_digest: policy.plan_digest, base_manifest_digest: policy.manifest_digest,
    scope, reset_epoch: 3, prerequisite_ids: ['fixture-7'], fixture_lease: fixtureLease,
    risk: { ...charterFixture().risk, source_ref: source.ref, source_sha256: source.sha256 },
    oracle: { ...charterFixture().oracle, source_ref: oracleSource.ref } })
  const common = { schema_version: 'qbt-exploration-parent-decision/v1', run_id: policy.run_id,
    policy_digest: pointer.policy_digest, kind: 'seed', parent_planned_ids: ['planned-A'],
    lease_assignment_digest: assigned.receipt_digest, rationale: 'Probe save and reopen risk' }
  return { runDir, decision: { ...common, source, oracle_source: oracleSource, charter } }
}
describe('parent exploration decision entry', () => {
  it('routes the public command and persists one immutable replay-safe seed', async () => {
    const files = await fixture()
    const decisionFile = join(files.runDir, 'operator-decision.json')
    await writeJson(decisionFile, files.decision)
    const opts = parseArgs(['submit-exploration-decision', files.runDir,
      '--exploration-decision-file', decisionFile])
    expect(opts.explorationDecisionFile).toBe(decisionFile)
    const output = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await expect(dispatchDirectVerb(opts)).resolves.toBe(true)
      const first = JSON.parse(output.mock.calls.at(-1)[0])
      expect(first).toMatchObject({ status: 'submitted', sequence: 1,
        decision_id: expect.stringMatching(/^[a-f0-9]{64}$/) })
      await expect(dispatchDirectVerb(opts)).resolves.toBe(true)
      expect(JSON.parse(output.mock.calls.at(-1)[0])).toMatchObject({ status: 'already_submitted',
        sequence: 1, decision_id: first.decision_id })
      const names = await readdir(join(files.runDir, 'exploration', 'parent_decisions'))
      expect(names.filter((name) => name.endsWith('.json'))).toEqual([
        `000000000001-${first.decision_id}.json`])
      const { listPendingParentDecisions } = await repository()
      expect(await listPendingParentDecisions(files.runDir)).toMatchObject([
        { sequence: 1, decision_id: first.decision_id, kind: 'seed' }])
    } finally { output.mockRestore() }
  })
  it('rejects changed source bytes and noncanonical parents before allocating a sequence', async () => {
    const files = await fixture()
    const { submitExplorationDecision } = await repository()
    await writeFile(join(files.runDir, files.decision.source.ref), 'changed\n')
    await expect(submitExplorationDecision({ runDir: files.runDir, decision: files.decision }))
      .rejects.toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_SOURCE_INVALID' })
    await writeFile(join(files.runDir, files.decision.source.ref), 'risk\n')
    const invalid = { ...files.decision, parent_planned_ids: ['planned-A', 'planned-A'] }
    await expect(submitExplorationDecision({ runDir: files.runDir, decision: invalid }))
      .rejects.toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_INVALID' })
    await expect(readdir(join(files.runDir, 'exploration', 'parent_decisions')))
      .rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('assigns restart-stable order and accepts only the exact follow-up field set', async () => {
    const files = await fixture()
    const api = await repository()
    const first = await api.submitExplorationDecision({ runDir: files.runDir, decision: files.decision })
    const followup = { schema_version: files.decision.schema_version, run_id: files.decision.run_id,
      policy_digest: files.decision.policy_digest, kind: 'followup',
      parent_planned_ids: ['planned-A'], lease_assignment_digest: files.decision.lease_assignment_digest,
      rationale: 'Distinguish persistence from cache', prior_charter_id: `aux-${'a'.repeat(64)}`,
      checkpoint_digest: 'b'.repeat(64), selected_action_id: 'load-eleven-rows' }
    const second = await api.submitExplorationDecision({ runDir: files.runDir, decision: followup })
    expect([first.sequence, second.sequence]).toEqual([1, 2])
    await expect(api.submitExplorationDecision({ runDir: files.runDir,
      decision: { ...followup, source: files.decision.source } }))
      .rejects.toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_INVALID' })
    expect((await api.listPendingParentDecisions(files.runDir)).map((row) => row.sequence)).toEqual([1, 2])
  })
  it('keeps held attempts pending and terminal receipts immutable', async () => {
    const files = await fixture(), api = await repository()
    const submitted = await api.submitExplorationDecision({ runDir: files.runDir, decision: files.decision })
    const attempt = { decision_id: submitted.decision_id, sequence: 1,
      authority_digest: 'c'.repeat(64), authority_cursor: 4, reason: 'required_priority' }
    await api.appendParentDecisionHeldAttempt(files.runDir, attempt)
    await expect(api.appendParentDecisionHeldAttempt(files.runDir, attempt)).resolves.toMatchObject({ status: 'already_recorded' })
    await expect(api.appendParentDecisionHeldAttempt(files.runDir, { ...attempt, authority_digest: 'e'.repeat(64), reason: 'lane_busy' })).resolves.toMatchObject({ status: 'recorded' })
    expect(await api.listPendingParentDecisions(files.runDir)).toHaveLength(1)
    const receipt = { decision_id: submitted.decision_id, sequence: 1, disposition: 'rejected',
      reason: 'source_changed', authority_digest: 'd'.repeat(64) }
    await expect(api.writeParentDecisionReceipt(files.runDir, receipt)).resolves
      .toMatchObject({ status: 'recorded' })
    await expect(api.writeParentDecisionReceipt(files.runDir, receipt)).resolves
      .toMatchObject({ status: 'already_recorded' })
    await expect(api.writeParentDecisionReceipt(files.runDir,
      { ...receipt, reason: 'other' })).rejects.toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_RECEIPT_CONFLICT' })
    const next = await api.submitExplorationDecision({ runDir: files.runDir,
      decision: { ...files.decision, rationale: 'Second independently queued risk probe' } })
    await expect(api.writeParentDecisionReceipt(files.runDir, { decision_id: next.decision_id,
      sequence: next.sequence, disposition: 'published', authority_digest: 'e'.repeat(64),
      aux_id: `aux-${'f'.repeat(64)}`, generation: 1, pointer_digest: '1'.repeat(64),
      reservation_digest: '2'.repeat(64) })).resolves.toMatchObject({ status: 'recorded' })
    expect(await api.listPendingParentDecisions(files.runDir)).toEqual([])
    expect((await readFile(join(files.runDir, 'exploration', 'parent_decisions',
      `${submitted.decision_id}.attempts.jsonl`), 'utf8')).trim().split('\n')).toHaveLength(2)
  })
  it('holds a missing queued lease and continues to a later independent seed', async () => {
    const files = await fixture(), api = await repository()
    const classify = (await import('../../lib/exploration/publicationAdmission.mjs')).parentDecisionFailureDisposition
    expect(['budget_exhausted', 'required_priority_unknown', 'charter_invalid', 'lease_mismatch', 'EXPLORATION_LEASE_ASSIGNMENT_INVALID'].map(classify)).toEqual(['held', 'held', 'rejected', 'held', 'rejected'])
    const held = await api.submitExplorationDecision({ runDir: files.runDir,
      decision: files.decision })
    const submitted = await api.submitExplorationDecision({ runDir: files.runDir,
      decision: { ...files.decision, rationale: 'Independent later seed' } })
    const auxId = `aux-${'a'.repeat(64)}`
    const publishCharter = vi.fn(async ({ parentDecision }) => {
      if (parentDecision.decision_id === held.decision_id) throw Object.assign(
        new Error('lease evidence missing'), { code: 'EXPLORATION_LEASE_EVIDENCE_UNAVAILABLE' })
      return { status: 'published', aux_id: auxId, generation: 1,
        pointer: { reservation_identity: { reservation_digest: 'b'.repeat(64) } } }
    })
    const { runControlTick } = await import('../../lib/execution-control/controlTick.mjs')
    const tick = await runControlTick({ runDir: files.runDir, publishCharter, dispatchAdvanceClaim: { kind: 'test-claim' } })
    expect(tick.exploration_decision).toMatchObject({ state: 'admitted',
      decision_id: submitted.decision_id, publication_receipt: { aux_id: auxId } })
    expect(publishCharter).toHaveBeenCalledTimes(2)
    expect(await api.listPendingParentDecisions(files.runDir)).toMatchObject([
      { decision_id: held.decision_id }])
  })
  it('composes with an active advance claim and fails closed on malformed durable order', async () => {
    const files = await fixture(), api = await repository()
    const { withDispatchAdvanceLock } = await import('../../lib/dispatch-control/dispatchAdvanceLock.mjs')
    const submitted = await withDispatchAdvanceLock(files.runDir, (dispatchAdvanceClaim) => (
      api.submitExplorationDecision({ runDir: files.runDir, decision: files.decision,
        dispatchAdvanceClaim })))
    await writeJson(join(files.runDir, 'exploration', 'parent_decisions',
      `000000000002-${submitted.decision_id}.json`), { ...submitted.decision, sequence: 2 })
    await expect(api.listPendingParentDecisions(files.runDir)).rejects
      .toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_STORE_INVALID' })
  })

  it('rejects decision-like symlinks and a queue sequence gap', async () => {
    const files = await fixture(), api = await repository()
    const first = await api.submitExplorationDecision({ runDir: files.runDir,
      decision: files.decision })
    const root = join(files.runDir, 'exploration', 'parent_decisions')
    const symlinkName = `000000000002-${'a'.repeat(64)}.json`
    await symlink(join(root, `000000000001-${first.decision_id}.json`),
      join(root, symlinkName))
    await expect(api.listPendingParentDecisions(files.runDir)).rejects
      .toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_STORE_INVALID' })
    await unlink(join(root, symlinkName))
    const second = await api.submitExplorationDecision({ runDir: files.runDir,
      decision: { ...files.decision, rationale: 'Second seed' } })
    await unlink(join(root, `000000000001-${first.decision_id}.json`))
    await expect(api.listPendingParentDecisions(files.runDir)).rejects
      .toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_STORE_INVALID' })
    expect(second.sequence).toBe(2)
  })

  it('rejects a decision file outside the run before public submission', async () => {
    const files = await fixture()
    const foreign = join(await mkdtemp(join(tmpdir(), 'qbt-parent-decision-foreign-')), 'decision.json')
    await writeJson(foreign, files.decision)
    const opts = parseArgs(['submit-exploration-decision', files.runDir,
      '--exploration-decision-file', foreign])
    await expect(dispatchDirectVerb(opts)).rejects
      .toMatchObject({ code: 'EXPLORATION_PARENT_DECISION_FILE_INVALID' })
  })
})

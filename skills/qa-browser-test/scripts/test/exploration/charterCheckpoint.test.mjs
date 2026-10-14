import { appendFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { prepareAuxiliaryCli, markAuxiliaryDispatchedCli } from '../../lib/execution-control/auxiliaryCli.mjs'
import { drainCheckpoints, readControllerEvents } from '../../lib/execution-control/controllerRepository.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { auxiliaryProposalDigest } from '../../lib/execution-control/auxiliaryIdentity.mjs'
import { validateAuxiliaryWork } from '../../lib/execution-control/auxiliaryWork.mjs'
import { assignExplorationLease } from '../../lib/exploration/leaseAuthority.mjs'
import { charter as charterFixture, sha } from './fixtures/charterValidationFixtures.mjs'
import { publishParentDecisionFixture } from './fixtures/charterTerminalLifecycleFixture.mjs'
const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const TEN_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 10 + 5000
const writeJson = async (path, value) => {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, canonicalLeanJson(value))
}
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-charter-checkpoint-'))
  const planDigest = sha('7')
  const scope = { ...charterFixture().scope, fixture_id: 'dossier-save' }
  const requirement = { prerequisite_id: 'fixture-7', scope, reset_epoch: 3,
    lease_requirements: { account: 'mstr1' } }
  const manifest = { coverage_contract_version: 3, plan_sha256: planDigest,
    units: [{ unit_id: 'planned-A', priority: 'P2', initial_status: 'pending' }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: planDigest, manifest_digest: manifestDigest, budgets: { exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: planDigest, manifest_digest: manifestDigest,
    bindings: [{ unit_id: 'planned-A', requires: [requirement] }] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(join(runDir, 'run.json'), { run_id: 'run-1', pw_session_name: 'session-1' })
  await writeJson(join(runDir, 'task.json'), { run_id: 'run-1', scenarios: [{ id: 'planned-A', priority: 'P2', status: 'pending' }] })
  const committed = await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  const leaseEvidenceRef = 'evidence/lease.json'
  await writeJson(join(runDir, leaseEvidenceRef), { operator: 'qa-owner' })
  const leaseEvidence = await readFile(join(runDir, leaseEvidenceRef))
  const assigned = await assignExplorationLease({ runDir, request: {
    schema_version: 'qbt-exploration-lease-request/v1', run_id: 'run-1',
    policy_digest: committed.policy_digest, parent_planned_ids: ['planned-A'],
    prerequisite_ids: ['fixture-7'], scope, reset_epoch: 3, fixture_id: 'dossier-save', account: 'mstr1',
    evidence: { ref: leaseEvidenceRef, sha256: sha256Bytes(leaseEvidence) } } })
  const fixtureLease = { lease_id: assigned.lease_id, fixture_id: 'dossier-save', account: 'mstr1', reset_epoch: 3 }
  const proposal = charterFixture({ charter_id: undefined, proposal_digest: undefined,
    source_fingerprint: undefined, generation: undefined, run_id: 'run-1',
    base_plan_digest: planDigest, base_manifest_digest: manifestDigest,
    scope, fixture_lease: fixtureLease })
  const published = await publishParentDecisionFixture({ runDir, charter: proposal,
    parentPlannedIds: ['planned-A'], leaseAssignmentDigest: assigned.receipt_digest })
  const manifestPath = join(runDir, 'auxiliary', published.aux_id, 'manifest.json')
  const auxiliary = JSON.parse(await readFile(manifestPath, 'utf8'))
  const owner = join(runDir, 'owner')
  await mkdir(owner, { recursive: true })
  const prepared = await prepareAuxiliaryCli({ runDir, auxiliaryFile: manifestPath,
    sessionOwnerDir: owner })
  await markAuxiliaryDispatchedCli({ runDir, auxId: published.aux_id, attempt: 1,
    subagent: 'qa-scenario-executor', manifestPath: prepared.manifest_path,
    session: 'session-1', sessionOwnerDir: owner })
  const attemptDir = join(runDir, 'auxiliary', published.aux_id, 'attempts', '1')
  const evidenceRef = `auxiliary/${published.aux_id}/attempts/1/evidence/observed.json`
  await writeJson(join(runDir, evidenceRef), { observed: true })
  return { runDir, published, auxiliary, manifestPath, attemptDir, evidenceRef, pointerPath: join(runDir, 'exploration', 'commits', `${published.aux_id}.json`) }
}
const checkpoint = (files, overrides = {}) => ({
  schema_version: 'qbt-observation/v1', run_id: 'run-1', kind: 'auxiliary',
  unit_id: files.published.aux_id, generation: 1, sequence: 1,
  observation_kind: 'progress', observed_at: '2026-09-24T08:00:00.000Z',
  summary: 'Observed the discriminating state', evidence_refs: [files.evidenceRef],
  source_fingerprint: files.auxiliary.source_fingerprint, scope: files.auxiliary.scope,
  ...overrides,
})
async function record(files, body) {
  const input = join(files.runDir, 'checkpoint-input.json')
  await writeJson(input, body)
  return spawnSync(process.execPath, [ENTRY, 'record-checkpoint', files.runDir,
    '--checkpoint-file', input], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
}
const noCheckpoint = (files, generation, sequence, unitId = files.published.aux_id) => readFile(join(
  files.runDir, 'auxiliary', unitId, 'attempts', String(generation), 'checkpoints', `${sequence}.json`), 'utf8')
  .then(() => false).catch((error) => error.code === 'ENOENT')
describe('exploration charter checkpoints', () => {
  it('rejects a symlinked auxiliary attempt before any checkpoint write', async () => {
    const files = await fixture()
    const outside = await mkdtemp(join(tmpdir(), 'qbt-checkpoint-outside-'))
    await rm(files.attemptDir, { recursive: true, force: true })
    await writeJson(join(outside, 'evidence', 'observed.json'), { outside: true })
    await symlink(outside, files.attemptDir)
    const rejected = await record(files, checkpoint(files))
    expect(rejected.status).toBe(1)
    expect(rejected.stderr).toContain('CHECKPOINT_EVIDENCE_INVALID')
    for (const path of [join(outside, 'checkpoints', '1.json'),
      join(outside, 'checkpoint_rejections', '1.json')]) {
      await expect(readFile(path)).rejects.toMatchObject({ code: 'ENOENT' })
    }
  })
  it.each(['checkpoints', 'checkpoint_rejections'])(
    'rejects a symlinked %s child before any output write', async (child) => {
      const files = await fixture()
      const outside = await mkdtemp(join(tmpdir(), 'qbt-checkpoint-child-outside-'))
      await symlink(outside, join(files.attemptDir, child))
      const body = child === 'checkpoints' ? checkpoint(files) : checkpoint(files, {
        scope: { ...files.auxiliary.scope, account: 'foreign' } })
      const rejected = await record(files, body)
      expect(rejected.status).toBe(1)
      await expect(readFile(join(outside, '1.json')))
        .rejects.toMatchObject({ code: 'ENOENT' })
      const alternate = child === 'checkpoints' ? 'checkpoint_rejections' : 'checkpoints'
      await expect(readFile(join(files.attemptDir, alternate, '1.json')))
        .rejects.toMatchObject({ code: 'ENOENT' })
    })
  it('rejects a symlinked duplicate checkpoint leaf before reading authority', async () => {
    const files = await fixture()
    const outside = join(await mkdtemp(join(tmpdir(), 'qbt-checkpoint-leaf-outside-')), '1.json')
    const bytes = canonicalLeanJson(checkpoint(files))
    await writeFile(outside, bytes)
    const checkpointDir = join(files.attemptDir, 'checkpoints')
    await mkdir(checkpointDir, { recursive: true })
    await symlink(outside, join(checkpointDir, '1.json'))
    const rejected = await record(files, checkpoint(files))
    expect(rejected.status).toBe(1)
    expect(rejected.stderr).toContain('CHECKPOINT_EVIDENCE_INVALID')
    expect(await readFile(outside, 'utf8')).toBe(bytes)
  })
  it('records pointer-authorized exploration checkpoint through public CLI and rejects drift',
    { timeout: TEN_SPAWN_BUDGET_MS }, async () => {
      const files = await fixture()
      const valid = await record(files, checkpoint(files))
      expect(valid.status, valid.stderr).toBe(0)
      expect(JSON.parse(valid.stdout).status).toBe('recorded')
      expect(JSON.parse((await record(files, checkpoint(files))).stdout).status).toBe('duplicate')
      await drainCheckpoints(files.runDir)
      const journal = await readControllerEvents(files.runDir)
      expect(journal.filter((event) => event.type === 'checkpoint'
        && event.unit_id === files.published.aux_id && event.sequence === 1)).toHaveLength(1)
      const pointer = JSON.parse(await readFile(files.pointerPath, 'utf8'))
      await rm(files.pointerPath)
      const missing = await record(files, checkpoint(files, { sequence: 2 }))
      expect(missing.stderr).toContain('EXPLORATION_PUBLICATION_AUTHORITY_INVALID')
      expect(await noCheckpoint(files, 1, 2)).toBe(true)
      await writeJson(files.pointerPath, { ...pointer, charter_digest: sha('f') })
      const mismatched = await record(files, checkpoint(files, { sequence: 3 }))
      expect(mismatched.stderr).toContain('EXPLORATION_PUBLICATION_AUTHORITY_INVALID')
      expect(await noCheckpoint(files, 1, 3)).toBe(true)
      await writeJson(files.pointerPath, pointer)
      const stale = await record(files, checkpoint(files, { generation: 2, sequence: 4 }))
      expect(stale.stderr).toContain('CHECKPOINT_GENERATION_STALE')
      expect(await noCheckpoint(files, 2, 4)).toBe(true)
      const foreignScope = await record(files, checkpoint(files, {
        sequence: 5, scope: { ...files.auxiliary.scope, account: 'foreign' } }))
      expect(foreignScope.stderr).toContain('CHECKPOINT_AUXILIARY_SCOPE_INVALID')
      expect(await noCheckpoint(files, 1, 5)).toBe(true)
      await writeJson(join(files.runDir, 'foreign.json'), { foreign: true })
      const foreignEvidence = await record(files, checkpoint(files, {
        sequence: 6, evidence_refs: ['foreign.json'] }))
      expect(foreignEvidence.stderr).toContain('CHECKPOINT_EVIDENCE_INVALID')
      expect(await noCheckpoint(files, 1, 6)).toBe(true)
      const manifestBytes = await readFile(files.manifestPath, 'utf8')
      const alias = 'alias-A'
      const aliasRef = `auxiliary/${alias}/attempts/1/evidence/observed.json`
      await writeJson(join(files.runDir, 'auxiliary', alias, 'manifest.json'),
        JSON.parse(manifestBytes))
      await writeJson(join(files.runDir, aliasRef), { forged: true })
      await appendFile(join(files.runDir, 'events.jsonl'), canonicalLeanJson({
        kind: 'object_start', stage: 'execution', attempt: 1,
        unit_kind: 'auxiliary', object_name: alias,
      }))
      const copied = await record(files, checkpoint(files, {
        unit_id: alias, evidence_refs: [aliasRef], sequence: 1 }))
      expect(copied.stderr).toContain('CHECKPOINT_AUXILIARY_IDENTITY_INVALID')
      expect(await noCheckpoint(files, 1, 1, alias)).toBe(true)
      const legacyAlias = 'alias-B'
      const legacyRef = `auxiliary/${legacyAlias}/attempts/1/evidence/observed.json`
      const legacyBody = { schema_version: 'qbt-auxiliary/v1', run_id: 'run-1',
        subtype: 'readiness', scope: files.auxiliary.scope, reset_epoch: 3,
        parent_planned_ids: ['planned-A'], body: { oracle: { expected: 'ready' } },
        budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {} }
      const legacy = validateAuxiliaryWork({ ...legacyBody,
        proposal_digest: auxiliaryProposalDigest(legacyBody) })
      await writeJson(join(files.runDir, 'auxiliary', legacyAlias, 'manifest.json'), legacy)
      await writeJson(join(files.runDir, legacyRef), { forged: true })
      await appendFile(join(files.runDir, 'events.jsonl'), canonicalLeanJson({
        kind: 'object_start', stage: 'execution', attempt: 1,
        unit_kind: 'auxiliary', object_name: legacyAlias,
      }))
      const legacyCopied = await record(files, checkpoint(files, { unit_id: legacyAlias,
        source_fingerprint: legacy.source_fingerprint, scope: legacy.scope,
        evidence_refs: [legacyRef], sequence: 1 }))
      expect(legacyCopied.stderr).toContain('CHECKPOINT_AUXILIARY_IDENTITY_INVALID')
      expect(await noCheckpoint(files, 1, 1, legacyAlias)).toBe(true)
      await writeFile(files.manifestPath, '{corrupt')
      const corrupt = await record(files, checkpoint(files, { sequence: 7 }))
      expect(corrupt.status).toBe(1)
      expect(await noCheckpoint(files, 1, 7)).toBe(true)
      await writeFile(files.manifestPath, manifestBytes)
    })
})

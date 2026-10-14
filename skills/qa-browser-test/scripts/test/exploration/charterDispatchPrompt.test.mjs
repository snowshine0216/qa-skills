import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { prepareAuxiliaryCli } from '../../lib/execution-control/auxiliaryCli.mjs'
import { assignExplorationLease } from '../../lib/exploration/leaseAuthority.mjs'
import { publishExplorationCharter } from '../../lib/exploration/charterPublication.mjs'
import { charter as charterFixture, sha } from './fixtures/charterValidationFixtures.mjs'

const writeJson = (path, value) => writeFile(path, canonicalLeanJson(value))
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-charter-prompt-'))
  const scope = { ...charterFixture().scope, fixture_id: 'dossier-save' }
  const requirement = { prerequisite_id: 'fixture-7', scope, reset_epoch: 3,
    lease_requirements: { account: 'mstr1' } }
  const manifest = { coverage_contract_version: 3, plan_sha256: sha('7'),
    units: [{ unit_id: 'planned-A', priority: 'P2', initial_status: 'pending',
      requires: [requirement] }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: manifest.plan_sha256, manifest_digest: manifestDigest,
    budgets: { exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest,
    bindings: [{ unit_id: 'planned-A', requires: [requirement] }] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(join(runDir, 'run.json'), { run_id: policy.run_id, pw_session_name: 'session-1' })
  await writeJson(join(runDir, 'task.json'), { scenarios: [
    { id: 'planned-A', priority: 'P2', status: 'pending' },
  ] })
  const committed = await commitExecutionPolicy({ runDir, policy, bindings,
    publicationSource: 'operator' })
  const evidenceRef = 'evidence/lease.json'
  await mkdir(join(runDir, 'evidence'), { recursive: true })
  await writeJson(join(runDir, evidenceRef), { operator: 'qa-owner' })
  const evidence = await readFile(join(runDir, evidenceRef))
  const assigned = await assignExplorationLease({ runDir, request: {
    schema_version: 'qbt-exploration-lease-request/v1', run_id: policy.run_id,
    policy_digest: committed.policy_digest, parent_planned_ids: ['planned-A'],
    prerequisite_ids: ['fixture-7'], scope, reset_epoch: 3, fixture_id: 'dossier-save',
    account: 'mstr1', evidence: { ref: evidenceRef, sha256: sha256Bytes(evidence) } } })
  const fixtureLease = { lease_id: assigned.lease_id, fixture_id: 'dossier-save',
    account: 'mstr1', reset_epoch: 3 }
  const charter = charterFixture({ charter_id: undefined, proposal_digest: undefined,
    source_fingerprint: undefined, generation: undefined, run_id: policy.run_id,
    base_plan_digest: policy.plan_digest, base_manifest_digest: policy.manifest_digest,
    scope, fixture_lease: fixtureLease })
  const publication = await publishExplorationCharter({ runDir, charter,
    parentPlannedIds: ['planned-A'], leaseAssignmentDigest: assigned.receipt_digest })
  return { runDir, charter, publication,
    auxiliaryFile: join(runDir, 'auxiliary', publication.aux_id, 'manifest.json') }
}

describe('exploration dispatch prompt', () => {
  it('dispatches exploration with receipted gateway instructions and frozen charter identity', async () => {
    const files = await fixture()
    const owner = join(files.runDir, 'owner')
    await mkdir(owner, { recursive: true })
    const prepared = await prepareAuxiliaryCli({ runDir: files.runDir,
      auxiliaryFile: files.auxiliaryFile, sessionOwnerDir: owner })
    const manifest = JSON.parse(await readFile(prepared.manifest_path, 'utf8'))
    const task = manifest.requests[0].dispatch.args.task
    const attemptRoot = `${files.runDir}/auxiliary/${files.publication.aux_id}/attempts/1`

    expect(task).toContain(`# Evidence-backed exploration charter`)
    expect(task).toContain(`The parent-owned charter id is ${files.publication.aux_id}`)
    expect(task).toContain(`run-exploration-action ${files.runDir} --aux-id ${files.publication.aux_id} --generation 1 --action-argv-file ${attemptRoot}/actions/action-<permit-sequence>.json`)
    expect(task).toContain(`record-checkpoint ${files.runDir}`)
    expect(task).toContain(`${attemptRoot}/control_response.json`)
    expect(task).toContain('There are at most 12 permits')
    expect(task).toContain('reservation deadline')
    expect(task).toContain('stop_safe')
    expect(task).toContain('no planned coverage credit')
    expect(task).not.toContain('playwright-cli')

    const corrupt = await fixture()
    const frozenPath = join(corrupt.runDir, 'exploration', 'charters',
      `${corrupt.publication.aux_id}.json`)
    const frozen = JSON.parse(await readFile(frozenPath, 'utf8'))
    await writeJson(frozenPath, { ...frozen, generation: 2 })
    const dispatchPath = join(corrupt.runDir, 'dispatch',
      `auxiliary-${corrupt.publication.aux_id}.json`)
    await expect(prepareAuxiliaryCli({ runDir: corrupt.runDir,
      auxiliaryFile: corrupt.auxiliaryFile, sessionOwnerDir: owner }))
      .rejects.toThrow('AUXILIARY_SUBTYPE_UNSUPPORTED')
    expect(existsSync(dispatchPath)).toBe(false)
  })
})

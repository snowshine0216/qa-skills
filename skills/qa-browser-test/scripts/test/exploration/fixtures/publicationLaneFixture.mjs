import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../../lib/execution-control/policyRepository.mjs'
import { prepareAuxiliaryCli, markAuxiliaryDispatchedCli } from '../../../lib/execution-control/auxiliaryCli.mjs'
import { assignExplorationLease } from '../../../lib/exploration/leaseAuthority.mjs'
import { publishParentDecisionFixture } from './charterTerminalLifecycleFixture.mjs'
import { charter as charterFixture } from './charterValidationFixtures.mjs'

export const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, canonicalLeanJson(value))
}

function coverageManifest(version, allUnits, competingInitial) {
  if (version === 1) return { coverage_contract_version: 1,
    plan_sha256: '7'.repeat(64), units: allUnits.map((row) => row.unit_id) }
  if (version === 2) return { coverage_contract_version: 2, plan_sha256: '7'.repeat(64),
    execution_units: allUnits.map((row) => ({ id: row.unit_id,
      source_scenario_id: row.unit_id, initial_status: 'pending', requires: row.requires })),
    source_scenarios: allUnits.map((row) => ({ id: row.unit_id, priority: row.priority })),
    checks: allUnits.map((row) => ({ check_id: `check-${row.unit_id}`,
      unit_id: row.unit_id,
      initial_status: row.unit_id === 'planned-B' ? competingInitial : 'pending' })) }
  return { coverage_contract_version: 3, plan_sha256: '7'.repeat(64), units: allUnits }
}

export async function publicationLaneFixture(priority = 'P2', version = 3,
  competingInitial = 'pending', { unboundCompeting = false } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-publication-lane-'))
  const scope = { environment_build: 'build-17', surface: 'Library-Dossier',
    account: 'mstr1', fixture_id: 'dossier-save', prerequisite_ids: ['fixture-7'] }
  const requirement = { prerequisite_id: 'fixture-7', scope, reset_epoch: 3,
    lease_requirements: { account: 'mstr1' } }
  const competingScope = { ...scope, prerequisite_ids: ['fixture-8'] }
  const competingRequirement = { prerequisite_id: 'fixture-8', scope: competingScope,
    reset_epoch: 3, lease_requirements: { account: 'mstr1' } }
  const competing = priority === 'P1' ? [{ unit_id: 'planned-B', priority: 'P1',
    initial_status: competingInitial, requires: [competingRequirement] }]
    : unboundCompeting ? [{ unit_id: 'planned-B', priority: 'P2',
      initial_status: 'pending', requires: [] }] : []
  const allUnits = [{ unit_id: 'planned-A', priority: 'P2', initial_status: 'pending',
    requires: [requirement] }, ...competing]
  const manifest = coverageManifest(version, allUnits, competingInitial)
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: manifest.plan_sha256, manifest_digest: sha256Bytes(canonicalLeanJson(manifest)),
    budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest,
    bindings: [{ unit_id: 'planned-A', requires: [requirement] },
      ...competing.map((row) => ({ unit_id: 'planned-B', requires: row.requires }))] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(join(runDir, 'run.json'), { run_id: policy.run_id, pw_session_name: 'session-1' })
  await writeJson(join(runDir, 'task.json'), version === 1
    ? { scenarios: allUnits.map((row) => ({ id: row.unit_id, priority: row.priority,
      status: row.initial_status })) }
    : version === 2 ? { scenarios: manifest.source_scenarios } : {})
  const committed = await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  const evidenceRef = 'evidence/lease.json'
  await writeJson(join(runDir, evidenceRef), { operator: 'qa-owner' })
  const request = { schema_version: 'qbt-exploration-lease-request/v1', run_id: policy.run_id,
    policy_digest: committed.policy_digest, parent_planned_ids: ['planned-A'],
    prerequisite_ids: ['fixture-7'], scope, reset_epoch: 3, fixture_id: 'dossier-save',
    account: 'mstr1', evidence: { ref: evidenceRef,
      sha256: sha256Bytes(await readFile(join(runDir, evidenceRef))) } }
  const lease = await assignExplorationLease({ runDir, request })
  const fixtureLease = { lease_id: lease.lease_id, fixture_id: request.fixture_id,
    account: request.account, reset_epoch: request.reset_epoch }
  const proposal = charterFixture({ charter_id: undefined, proposal_digest: undefined,
    source_fingerprint: undefined, generation: undefined, run_id: policy.run_id,
    base_plan_digest: policy.plan_digest, base_manifest_digest: policy.manifest_digest,
    scope, reset_epoch: 3, prerequisite_ids: ['fixture-7'], fixture_lease: fixtureLease })
  const input = { runDir, charter: proposal, parentPlannedIds: ['planned-A'],
    leaseAssignmentDigest: lease.receipt_digest }
  return { runDir, scope, competingScope, input }
}

export const realV3Dispatch = (accountUsername = 'mstr1') => ({
  stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'planned-B', generation: 1,
  account_username: accountUsername, session: 'session-1',
})

export const proposalVariant = (input, token) => ({ ...input,
  charter: { ...input.charter, hypothesis: { ...input.charter.hypothesis,
    statement: `${input.charter.hypothesis.statement} ${token}` } } })

export const blockerEvent = (files) => ({ observation_kind: 'prerequisite_failure',
  run_id: 'run-1', unit_id: 'planned-B', generation: 1, sequence: 1,
  evidence_refs: ['evidence/blocker.json'], blocker_candidate: {
    prerequisite_id: 'fixture-8', scope: files.competingScope, reset_epoch: 3,
    cause_class: 'fixture' } })

export async function preparedBooking(files) {
  const published = await publishParentDecisionFixture(files.input)
  const owner = join(files.runDir, 'owner')
  await mkdir(owner, { recursive: true })
  const auxiliaryFile = join(files.runDir, 'auxiliary', published.aux_id, 'manifest.json')
  const prepared = await prepareAuxiliaryCli({ runDir: files.runDir, auxiliaryFile,
    sessionOwnerDir: owner })
  const mark = () => markAuxiliaryDispatchedCli({ runDir: files.runDir,
    auxId: published.aux_id, attempt: 1, subagent: 'qa-scenario-executor',
    manifestPath: prepared.manifest_path, session: 'session-1', sessionOwnerDir: owner })
  return { published, mark }
}

export async function setV1CompetingStatus(runDir, status) {
  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
  await writeJson(join(runDir, 'task.json'), { ...task,
    scenarios: task.scenarios.map((row) => row.id === 'planned-B' ? { ...row, status } : row) })
}

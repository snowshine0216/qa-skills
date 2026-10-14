import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy,
  readCommittedExecutionPolicy } from '../../../lib/execution-control/policyRepository.mjs'
import { readStageDispatches } from '../../../lib/dispatch-control/stageDispatchLedger.mjs'
import { prepareAuxiliaryCli, markAuxiliaryDispatchedCli } from '../../../lib/execution-control/auxiliaryCli.mjs'
import { commitAuxiliaryResult } from '../../../lib/execution-control/auxiliaryCommit.mjs'
import { appendControllerEvent } from '../../../lib/execution-control/controllerRepository.mjs'
import { consumeActionPermit, readActionBudget,
  recordActionPermitOutcome } from '../../../lib/exploration/actionBudget.mjs'
import { assignExplorationLease } from '../../../lib/exploration/leaseAuthority.mjs'
import { publishExplorationCharter } from '../../../lib/exploration/charterPublication.mjs'
import { submitExplorationDecision,
  writeParentDecisionReceipt } from '../../../lib/exploration/parentDecisionRepository.mjs'
import { charter as charterFixture, sha } from './charterValidationFixtures.mjs'
import { installRuntimeBinding } from '../../dispatch-control/terminationLifecycleFixtures.mjs'

const writeJson = async (path, value) => {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, canonicalLeanJson(value))
}

export async function publishParentDecisionFixture(input) {
  const source = { ref: 'evidence/parent-risk.md', sha256: sha256Bytes('risk\n') }
  const oracle = { ref: 'evidence/parent-oracle.md', sha256: sha256Bytes('oracle\n') }
  await Promise.all([writeFile(join(input.runDir, source.ref), 'risk\n'),
    writeFile(join(input.runDir, oracle.ref), 'oracle\n')])
  const charter = { ...input.charter,
    risk: { ...input.charter.risk, source_ref: source.ref, source_sha256: source.sha256 },
    oracle: { ...input.charter.oracle, source_ref: oracle.ref } }
  const committed = await readCommittedExecutionPolicy(input.runDir)
  const decision = { schema_version: 'qbt-exploration-parent-decision/v1',
    run_id: charter.run_id, policy_digest: committed.pointer.policy_digest, kind: 'seed',
    parent_planned_ids: input.parentPlannedIds,
    lease_assignment_digest: input.leaseAssignmentDigest,
    rationale: 'Exercise the published exploration charter', source, oracle_source: oracle, charter }
  const submitted = await submitExplorationDecision({ runDir: input.runDir, decision })
  const published = await publishExplorationCharter({ ...input, charter,
    parentDecision: submitted.decision })
  await writeParentDecisionReceipt(input.runDir, { decision_id: submitted.decision_id,
    sequence: submitted.sequence, disposition: 'published', authority_digest: 'a'.repeat(64),
    aux_id: published.aux_id, generation: published.generation,
    pointer_digest: sha256Bytes(canonicalLeanJson(published.pointer)),
    reservation_digest: published.pointer.reservation_identity.reservation_digest })
  return published
}

async function publishedFixture({ runtimeBinding = false } = {}) {
  const tempRoot = runtimeBinding ? await realpath(tmpdir()) : tmpdir()
  const runDir = await mkdtemp(join(tempRoot, 'qbt-charter-terminal-'))
  const planDigest = sha('7')
  const manifest = { coverage_contract_version: 3, plan_sha256: planDigest,
    units: [{ unit_id: 'planned-A', priority: 'P2', initial_status: 'pending' }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: planDigest, manifest_digest: manifestDigest, budgets: { exploration: 1 } }
  const base = charterFixture()
  const scope = { ...base.scope, fixture_id: 'dossier-save' }
  const requirement = { prerequisite_id: 'fixture-7', scope,
    reset_epoch: 3, lease_requirements: { account: 'mstr1' } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: planDigest,
    manifest_digest: manifestDigest,
    bindings: [{ unit_id: 'planned-A', requires: [requirement] }] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(join(runDir, 'run.json'), { run_id: 'run-1', pw_session_name: 'session-1' })
  const committed = await commitExecutionPolicy({ runDir, policy, bindings,
    publicationSource: 'operator' })
  const evidenceRef = 'evidence/lease.json'
  await writeJson(join(runDir, evidenceRef), { operator: 'qa-owner' })
  const evidence = await readFile(join(runDir, evidenceRef))
  const assigned = await assignExplorationLease({ runDir, request: {
    schema_version: 'qbt-exploration-lease-request/v1', run_id: 'run-1',
    policy_digest: committed.policy_digest, parent_planned_ids: ['planned-A'],
    prerequisite_ids: ['fixture-7'], scope, reset_epoch: 3, fixture_id: 'dossier-save',
    account: 'mstr1', evidence: { ref: evidenceRef, sha256: sha256Bytes(evidence) } } })
  const fixtureLease = { lease_id: assigned.lease_id, fixture_id: 'dossier-save',
    account: 'mstr1', reset_epoch: 3 }
  const proposal = charterFixture({ charter_id: undefined, proposal_digest: undefined,
    source_fingerprint: undefined, generation: undefined, run_id: 'run-1',
    base_plan_digest: planDigest, base_manifest_digest: manifestDigest,
    scope, fixture_lease: fixtureLease })
  const published = await publishParentDecisionFixture({ runDir, charter: proposal,
    parentPlannedIds: ['planned-A'], leaseAssignmentDigest: assigned.receipt_digest })
  const auxiliary = JSON.parse(await readFile(join(runDir, 'auxiliary', published.aux_id,
    'manifest.json'), 'utf8'))
  const owner = join(runDir, 'owner')
  await mkdir(owner, { recursive: true })
  const prepared = await prepareAuxiliaryCli({ runDir,
    auxiliaryFile: join(runDir, 'auxiliary', published.aux_id, 'manifest.json'),
    sessionOwnerDir: owner })
  await markAuxiliaryDispatchedCli({ runDir, auxId: published.aux_id, attempt: 1,
    subagent: 'qa-scenario-executor', manifestPath: prepared.manifest_path,
    session: 'session-1', sessionOwnerDir: owner })
  if (runtimeBinding) {
    const [record] = await readStageDispatches(runDir, 'execution')
    await installRuntimeBinding(runDir, record)
  }
  return { runDir, auxiliary, published }
}

async function recordObservation(files) {
  const attempt = join(files.runDir, 'auxiliary', files.published.aux_id, 'attempts', '1')
  const evidenceRef = `auxiliary/${files.published.aux_id}/attempts/1/evidence/observation.json`
  await writeJson(join(files.runDir, evidenceRef), { observed: 'selection persisted' })
  const checkpoint = { schema_version: 'qbt-observation/v1',
    run_id: 'run-1', kind: 'auxiliary', unit_id: files.published.aux_id, generation: 1,
    sequence: 1, observation_kind: 'progress', observed_at: new Date().toISOString(),
    summary: 'Observed persisted selection', evidence_refs: [evidenceRef],
    source_fingerprint: files.auxiliary.source_fingerprint, scope: files.auxiliary.scope }
  await writeJson(join(attempt, 'checkpoints', '1.json'), checkpoint)
  await appendControllerEvent(files.runDir, { type: 'checkpoint', ...checkpoint,
    checkpoint_digest: sha256Bytes(canonicalLeanJson(checkpoint)) })
  await writeJson(join(attempt, 'checkpoint_receipt.json'), {
    schema_version: 'qbt-checkpoint-receipt/v1', generation: 1,
    highest_contiguous_sequence: 1 })
  const actionPath = join(attempt, 'actions', 'action-1.json')
  const actionBytes = canonicalLeanJson(['snapshot'])
  await mkdir(join(actionPath, '..'), { recursive: true })
  await writeFile(actionPath, actionBytes)
  const routeRef = `auxiliary/${files.published.aux_id}/attempts/1/actions/action-1.json.route-receipt.json`
  const route = { aux_id: files.published.aux_id, generation: 1,
    argv_path: actionPath, argv_sha256: sha256Bytes(actionBytes), action_sequence: 1 }
  await writeJson(`${actionPath}.route-claim.json`, {
    schema_version: 'qbt-exploration-action-route-claim/v1', ...route })
  await writeJson(join(files.runDir, routeRef), {
    schema_version: 'qbt-exploration-action-route-receipt/v1', ...route,
    status: 'completed', permit_sequence: 1 })
  const permit = await consumeActionPermit({ runDir: files.runDir,
    auxId: files.published.aux_id, generation: 1 })
  await recordActionPermitOutcome({ runDir: files.runDir, auxId: files.published.aux_id,
    generation: 1, sequence: permit.sequence, completedAt: Date.now(), elapsedSeconds: 1,
    timedOut: false, overshootSeconds: 0 })
  return { attempt, evidenceRef, permit, routeRef }
}

export async function prepareTerminalCommitFixture(options = {}) {
  const files = await publishedFixture(options)
  const observed = await recordObservation(files)
  const started = new Date(Date.now() - 1000).toISOString(), finished = new Date().toISOString()
  const result = { schema_version: 'qbt-auxiliary-result/v1', run_id: 'run-1',
    aux_id: files.published.aux_id, generation: 1, proposal_digest: files.auxiliary.proposal_digest,
    source_fingerprint: files.auxiliary.source_fingerprint, scope: files.auxiliary.scope,
    reset_epoch: files.auxiliary.reset_epoch, outcome: 'passed', observations: [],
    evidence_refs: [observed.evidenceRef], oracle: files.auxiliary.body.oracle,
    positive_control: { passed: true, evidence_refs: [observed.evidenceRef] },
    action_receipt_refs: [observed.routeRef],
    started_at: started, finished_at: finished, active_seconds: 1,
    usage: { input_tokens: 1, output_tokens: 1, usd_estimate: 0 } }
  const resultFile = join(observed.attempt, 'result-input.json')
  await writeJson(resultFile, result)
  const records = new Set()
  const publishDisposition = async ({ terminalReceipt }) => {
    records.add(terminalReceipt.canonical_result_sha256)
  }
  return { files, result, resultFile, records, publishDisposition }
}

export async function runTerminalLifecycle() {
  const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
  const { files, resultFile, records, publishDisposition } = prepared
  let crash
  try {
    await commitAuxiliaryResult({ runDir: files.runDir, auxId: files.published.aux_id,
      generation: 1, resultFile, publishDisposition,
      _afterTerminalReceipt: () => { throw Object.assign(new Error('crash'),
        { code: 'TEST_AFTER_TERMINAL' }) } })
  } catch (error) { crash = error.code }
  const resumed = await commitAuxiliaryResult({ runDir: files.runDir,
    auxId: files.published.aux_id, generation: 1, resultFile, publishDisposition })
  const replay = await commitAuxiliaryResult({ runDir: files.runDir,
    auxId: files.published.aux_id, generation: 1, resultFile, publishDisposition })
  return { crash, resumed, replay,
    budget: await readActionBudget(files.runDir, files.published.aux_id, 1),
    journalCalls: records.size }
}

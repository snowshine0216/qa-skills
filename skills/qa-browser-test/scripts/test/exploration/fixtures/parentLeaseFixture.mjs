import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../../lib/execution-control/policyRepository.mjs'
import { prepareAuxiliaryCli, markAuxiliaryDispatchedCli } from '../../../lib/execution-control/auxiliaryCli.mjs'
import { assignExplorationLease } from '../../../lib/exploration/leaseAuthority.mjs'
import { readActionBudget } from '../../../lib/exploration/actionBudget.mjs'
import { actionBudgetReservationDigest } from '../../../lib/run-reporting/usageTiming.mjs'
import { publishExplorationCharter } from '../../../lib/exploration/charterPublication.mjs'
import { charter as charterFixture } from './charterValidationFixtures.mjs'
import { auxiliaryProposalDigest } from '../../../lib/execution-control/auxiliaryIdentity.mjs'
import { validateExplorationAuxiliaryWork } from '../../../lib/execution-control/auxiliaryWork.mjs'
import { submitExplorationDecision, writeParentDecisionReceipt } from '../../../lib/exploration/parentDecisionRepository.mjs'

export const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, canonicalLeanJson(value))
}

export const mark = (files) => markAuxiliaryDispatchedCli({
  runDir: files.runDir, auxId: files.auxiliary.aux_id, attempt: 1,
  subagent: 'qa-scenario-executor', manifestPath: files.prepared.manifest_path,
  session: 'session-1', sessionOwnerDir: files.owner,
})

export async function fixture({ dualPrerequisite = false, boundFixture = true,
  unboundCompeting = false } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-parent-lease-'))
  const scope = { environment_build: 'build-17', surface: 'Library-Dossier',
    ...(boundFixture ? { fixture_id: 'dossier-save' } : {}), account: 'mstr1',
    prerequisite_ids: dualPrerequisite ? ['fixture-7', 'fixture-8'] : ['fixture-7'] }
  const requirements = scope.prerequisite_ids.map((prerequisite_id) => ({ prerequisite_id,
    scope, reset_epoch: 3, lease_requirements: { account: 'mstr1' } }))
  const competing = unboundCompeting
    ? [{ unit_id: 'planned-B', priority: 'P2', requires: [] }] : []
  const manifest = { coverage_contract_version: 3, plan_sha256: '7'.repeat(64),
    units: [{ unit_id: 'planned-A', priority: 'P2', requires: requirements }, ...competing] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: manifest.plan_sha256, manifest_digest: manifestDigest,
    budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: policy.plan_digest, manifest_digest: policy.manifest_digest,
    bindings: [{ unit_id: 'planned-A', requires: requirements },
      ...competing.map((row) => ({ unit_id: row.unit_id, requires: row.requires }))] }
  await Promise.all([
    writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest),
    writeJson(join(runDir, 'run.json'), { run_id: policy.run_id, pw_session_name: 'session-1' }),
  ])
  const pointer = await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  const evidenceRef = 'evidence/operator-lease.json'
  const evidencePath = join(runDir, evidenceRef)
  await mkdir(join(runDir, 'evidence'), { recursive: true })
  await writeFile(evidencePath, '{"operator":"qa-owner","fixture":"dossier-save"}\n')
  const request = { schema_version: 'qbt-exploration-lease-request/v1', run_id: policy.run_id,
    policy_digest: pointer.policy_digest, parent_planned_ids: ['planned-A'],
    prerequisite_ids: scope.prerequisite_ids, scope, reset_epoch: 3,
    fixture_id: 'dossier-save', account: 'mstr1',
    evidence: { ref: evidenceRef, sha256: sha256Bytes(await readFile(evidencePath, 'utf8')) } }
  const leaseFile = join(runDir, 'operator-lease-request.json')
  await writeJson(leaseFile, request)
  return { runDir, request, leaseFile, policy, pointer }
}

async function rewriteLegacyAuxiliary(files, published, auxiliary, reserved) {
  const { lease_assignment_digest: ignored, ...body } = auxiliary.body
  const { aux_id: ignoredId, proposal_digest: ignoredProposal,
    source_fingerprint: ignoredSource, ...envelope } = { ...auxiliary, body }
  const priorId = auxiliary.aux_id
  const next = validateExplorationAuxiliaryWork({ ...envelope,
    proposal_digest: auxiliaryProposalDigest(envelope) })
  const priorCharter = JSON.parse(await readFile(join(files.runDir, 'exploration', 'charters', `${priorId}.json`)))
  const charter = { ...priorCharter, charter_id: next.aux_id,
    proposal_digest: next.proposal_digest, source_fingerprint: next.source_fingerprint }
  const { reservation_digest: prior, ...budgetBody } = { ...reserved, aux_id: next.aux_id }
  const budget = { ...budgetBody, reservation_digest: actionBudgetReservationDigest(budgetBody) }
  await mkdir(join(files.runDir, 'auxiliary', next.aux_id), { recursive: true })
  const pointer = { ...published.pointer, aux_id: next.aux_id,
    proposal_digest: next.proposal_digest, charter_digest: sha256Bytes(canonicalLeanJson(charter)),
    auxiliary_digest: sha256Bytes(canonicalLeanJson(next)), reservation_identity: {
      aux_id: next.aux_id, generation: 1, reservation_digest: budget.reservation_digest } }
  await Promise.all([
    writeJson(join(files.runDir, 'auxiliary', next.aux_id, 'manifest.json'), next),
    writeJson(join(files.runDir, 'exploration', 'charters', `${next.aux_id}.json`), charter),
    writeJson(join(files.runDir, 'exploration', 'commits', `${next.aux_id}.json`), pointer),
  ])
  await rename(join(files.runDir, 'exploration', 'action-budgets', `${priorId}-1.json`),
    join(files.runDir, 'exploration', 'action-budgets', `${next.aux_id}-1.json`))
  await writeJson(join(files.runDir, 'exploration', 'action-budgets', `${next.aux_id}-1.json`), budget)
  await Promise.all([
    rm(join(files.runDir, 'auxiliary', priorId), { recursive: true }),
    rm(join(files.runDir, 'exploration', 'charters', `${priorId}.json`)),
    rm(join(files.runDir, 'exploration', 'commits', `${priorId}.json`)),
  ])
  return { auxiliary: next, reserved: budget }
}

async function preparePublishedFixture(files, assigned) {
  const fixtureLease = { lease_id: assigned.lease_id, fixture_id: files.request.fixture_id,
    account: files.request.account, reset_epoch: files.request.reset_epoch }
  const source = { ref: 'evidence/risk.md', sha256: sha256Bytes('risk\n') }
  const oracleSource = { ref: 'evidence/oracle.md', sha256: sha256Bytes('oracle\n') }
  await Promise.all([writeFile(join(files.runDir, source.ref), 'risk\n'),
    writeFile(join(files.runDir, oracleSource.ref), 'oracle\n')])
  const base = charterFixture()
  const proposal = charterFixture({ charter_id: undefined, proposal_digest: undefined,
    source_fingerprint: undefined, generation: undefined, run_id: files.policy.run_id,
    base_plan_digest: files.policy.plan_digest, base_manifest_digest: files.policy.manifest_digest,
    scope: files.request.scope, reset_epoch: files.request.reset_epoch,
    prerequisite_ids: files.request.prerequisite_ids, fixture_lease: fixtureLease,
    risk: { ...base.risk, source_ref: source.ref, source_sha256: source.sha256 },
    oracle: { ...base.oracle, source_ref: oracleSource.ref } })
  const decision = { schema_version: 'qbt-exploration-parent-decision/v1',
    run_id: files.policy.run_id, policy_digest: files.pointer.policy_digest, kind: 'seed',
    parent_planned_ids: files.request.parent_planned_ids,
    lease_assignment_digest: assigned.receipt_digest, rationale: 'Probe save and reopen risk',
    source, oracle_source: oracleSource, charter: proposal }
  const submitted = await submitExplorationDecision({ runDir: files.runDir, decision })
  const published = await publishExplorationCharter({ runDir: files.runDir, charter: proposal,
    parentPlannedIds: files.request.parent_planned_ids,
    leaseAssignmentDigest: assigned.receipt_digest })
  await writeParentDecisionReceipt(files.runDir, { decision_id: submitted.decision_id,
    sequence: submitted.sequence, disposition: 'published', authority_digest: 'a'.repeat(64),
    aux_id: published.aux_id, generation: 1,
    pointer_digest: sha256Bytes(canonicalLeanJson(published.pointer)),
    reservation_digest: published.pointer.reservation_identity.reservation_digest })
  return { fixtureLease, source, oracleSource, submitted, published }
}

export async function publishedBookingFixture({ includeLeaseDigest = true, legacyBudget = false,
  unboundCompeting = false } = {}) {
  const files = await fixture({ unboundCompeting })
  const assigned = await assignExplorationLease({ runDir: files.runDir, request: files.request })
  const published = await preparePublishedFixture(files, assigned)
  let auxiliary = JSON.parse(await readFile(join(files.runDir, 'auxiliary',
    published.published.aux_id, 'manifest.json')))
  let reserved = await readActionBudget(files.runDir, auxiliary.aux_id, 1)
  if (!includeLeaseDigest) ({ auxiliary, reserved } = await rewriteLegacyAuxiliary(
    files, published.published, auxiliary, reserved))
  const { authority_version: version, planned_source_digest: plannedSource,
    planned_receipt_refs: refs, overall_deadline: deadline, deadline_sources: sources,
    measurement_at: measured, reservation_digest: priorDigest, ...legacyBody } = reserved
  const budget = legacyBudget
    ? { ...legacyBody, reservation_digest: actionBudgetReservationDigest(legacyBody) } : reserved
  if (legacyBudget) {
    await writeJson(join(files.runDir, 'exploration', 'action-budgets', `${auxiliary.aux_id}-1.json`), budget)
    const pointerPath = join(files.runDir, 'exploration', 'commits', `${auxiliary.aux_id}.json`)
    const pointer = JSON.parse(await readFile(pointerPath))
    await writeJson(pointerPath, { ...pointer, reservation_identity: {
      ...pointer.reservation_identity, reservation_digest: budget.reservation_digest } })
  }
  const owner = join(files.runDir, 'owner')
  await mkdir(owner, { recursive: true })
  const prepared = await prepareAuxiliaryCli({ runDir: files.runDir,
    auxiliaryFile: join(files.runDir, 'auxiliary', auxiliary.aux_id, 'manifest.json'),
    sessionOwnerDir: owner })
  return { ...files, assigned, ...published, auxiliary, owner, prepared }
}

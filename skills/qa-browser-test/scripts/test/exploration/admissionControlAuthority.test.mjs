import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { auxiliaryIdentity,
  auxiliaryProposalDigest } from '../../lib/execution-control/auxiliaryIdentity.mjs'
import { exactExplorationCommitAuthority } from '../../lib/exploration/admissionAuthority.mjs'
import { setExplorationAdmission } from '../../lib/exploration/admissionControl.mjs'
import { charter as charterFixture } from './fixtures/charterValidationFixtures.mjs'
const sha = (value) => value.repeat(64)
const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value)}\n`)
}
const planDigest = sha('d')
const coverageManifest = { coverage_contract_version: 3, plan_sha256: planDigest, units: [] }
const coverageDigest = sha256Bytes(canonicalLeanJson(coverageManifest))
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-exploration-disable-authority-'))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: baseCharter.run_id,
    mode: 'enforce', plan_digest: planDigest, manifest_digest: coverageDigest,
    budgets: { exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: planDigest,
    manifest_digest: coverageDigest, bindings: [] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), coverageManifest)
  await writeJson(join(runDir, 'run.json'), { run_id: baseCharter.run_id })
  await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  await setExplorationAdmission(runDir, 'draining')
  return { runDir, policy, policyDigest: sha256Bytes(canonicalLeanJson(policy)) }
}
const baseCharter = charterFixture({ base_plan_digest: planDigest, base_manifest_digest: coverageDigest })
const envelope = { schema_version: 'qbt-auxiliary/v1', run_id: baseCharter.run_id,
  subtype: 'exploration', scope: baseCharter.scope, reset_epoch: baseCharter.reset_epoch,
  parent_planned_ids: ['planned-A'], body: { oracle: baseCharter.oracle,
    base_plan_digest: baseCharter.base_plan_digest,
    base_manifest_digest: baseCharter.base_manifest_digest,
    parent_requirement_ids: baseCharter.parent_requirement_ids,
    prerequisite_ids: baseCharter.prerequisite_ids, risk_source: {
      ref: baseCharter.risk.source_ref, sha256: baseCharter.risk.source_sha256 },
    fixture_lease: baseCharter.fixture_lease, lineage: baseCharter.lineage },
  budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {} }
const proposalDigest = auxiliaryProposalDigest(envelope)
const auxId = auxiliaryIdentity({ ...envelope, proposal_digest: proposalDigest })
const frozen = { ...envelope, proposal_digest: proposalDigest, aux_id: auxId }
const auxiliary = () => ({ ...frozen,
  source_fingerprint: sha256Bytes(canonicalLeanJson(frozen)) })
const identity = () => dispatchIdentity({ kind: 'auxiliary', unitId: auxId,
  generation: 1, requestDigest: sha('c') })
const browserAuthority = () => {
  const body = { schema_version: 'qbt-action-browser-authority/v1', run_id: baseCharter.run_id,
    aux_id: auxId, generation: 1, executable: 'playwright-cli', session: 'session-1',
    session_owner_dir: '/run/owner', dispatch_digest: identity().dispatch_digest }
  return { ...body, authority_digest: sha256Bytes(canonicalLeanJson(body)) }
}
async function writeBooked(runDir) {
  await writeJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [{
    stage: 'execution', unit_kind: 'auxiliary', unit_id: auxId, generation: 1,
    dispatch_identity: identity(), manifest_path: '/run/dispatch.json', session: 'session-1',
    session_owner_dir: '/run/owner',
  }])
}
async function writeSettledBundle(runDir) {
  const attemptDir = join(runDir, 'auxiliary', auxId, 'attempts', '1')
  const actor = { subagent: 'qa-scenario-executor', manifest_path: '/run/dispatch.json' }
  const result = { schema_version: 'qbt-auxiliary-result/v1', aux_id: auxId,
    generation: 1, proposal_digest: proposalDigest, outcome: 'cancelled',
    finished_at: '2026-09-24T00:00:00.000Z' }
  await writeBooked(runDir)
  await writeJson(join(attemptDir, 'attempt.json'), { schema_version: 'qbt-auxiliary-attempt/v1',
    aux_id: auxId, generation: 1, status: 'dispatched', actor })
  await writeJson(join(runDir, 'auxiliary', auxId, 'result.json'), result)
  await writeJson(join(attemptDir, 'terminal_actor_receipt.json'), {
    schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: auxId, generation: 1,
    proposal_digest: proposalDigest, outcome: result.outcome, finished_at: result.finished_at,
    canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)),
    dispatch_identity: identity(), screenshot_basenames: [], actor,
  })
}
async function writeCommitAuthority(runDir, policyDigest) {
  const frozenAuxiliary = auxiliary()
  const charter = { ...baseCharter, charter_id: auxId, proposal_digest: proposalDigest,
    source_fingerprint: frozenAuxiliary.source_fingerprint, generation: 1 }
  await writeJson(join(runDir, 'exploration', 'charters', `${auxId}.json`), charter)
  await writeJson(join(runDir, 'auxiliary', auxId, 'manifest.json'), frozenAuxiliary)
  await writeJson(join(runDir, 'exploration', 'commits', `${auxId}.json`), {
    schema_version: 'qbt-exploration-commit/v1', aux_id: auxId,
    proposal_digest: proposalDigest, base_policy_digest: policyDigest,
    charter_digest: sha256Bytes(canonicalLeanJson(charter)),
    auxiliary_digest: sha256Bytes(canonicalLeanJson(frozenAuxiliary)),
    reservation_identity: { aux_id: auxId, generation: 1 },
  })
  return { charter, frozenAuxiliary }
}
async function writeShallowCommitAuthority(runDir, policyDigest) {
  const charter = { schema_version: 'qbt-exploration/v1', charter_id: auxId,
    proposal_digest: proposalDigest }
  const frozenAuxiliary = { schema_version: 'qbt-auxiliary/v1', aux_id: auxId,
    subtype: 'exploration', proposal_digest: proposalDigest }
  await writeJson(join(runDir, 'exploration', 'charters', `${auxId}.json`), charter)
  await writeJson(join(runDir, 'auxiliary', auxId, 'manifest.json'), frozenAuxiliary)
  await writeJson(join(runDir, 'exploration', 'commits', `${auxId}.json`), {
    schema_version: 'qbt-exploration-commit/v1', aux_id: auxId,
    proposal_digest: proposalDigest, base_policy_digest: policyDigest,
    charter_digest: sha256Bytes(canonicalLeanJson(charter)),
    auxiliary_digest: sha256Bytes(canonicalLeanJson(frozenAuxiliary)),
    reservation_identity: { aux_id: auxId, generation: 1 } })
}
async function writeSettledReservation(runDir, receipt) {
  const reservation = { schema_version: 'qbt-exploration-action-budget/v1', aux_id: auxId,
    generation: 1, planned_active_seconds: 3600, allowance_seconds: 720,
    reserved_seconds: 300, reserved_at: '2026-09-24T00:00:00.000Z',
    deadline: '2026-09-24T00:05:00.000Z', permits_total: 12 }
  const reservationDigest = sha256Bytes(canonicalLeanJson(reservation))
  await writeJson(join(runDir, 'exploration', 'action-budgets', `${auxId}-1.json`), {
    ...reservation, status: 'settled', permits: [], browser_binding_state: 'bound',
    browser_authority: browserAuthority(), reservation_digest: reservationDigest,
    spent_seconds: 0, refunded_seconds: 300,
    terminal_receipt_sha256: sha256Bytes(canonicalLeanJson(receipt)),
  })
  return reservationDigest
}
describe('exploration disable authority', () => {
  it('fails closed when an auxiliary manifest is unreadable or lacks subtype authority', async () => {
    for (const content of ['{', JSON.stringify({ schema_version: 'qbt-auxiliary/v1', aux_id: auxId })]) {
      const files = await fixture()
      const path = join(files.runDir, 'auxiliary', auxId, 'manifest.json')
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, content)
      await expect(setExplorationAdmission(files.runDir, 'disabled'))
        .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    }
  })
  it('holds a booked exploration dispatch when attempt publication is missing', async () => {
    const files = await fixture()
    await writeJson(join(files.runDir, 'auxiliary', auxId, 'manifest.json'), auxiliary())
    await writeBooked(files.runDir)
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
  })
  it('holds an exploration commit pointer whose auxiliary projection is missing', async () => {
    const files = await fixture()
    await writeJson(join(files.runDir, 'exploration', 'commits', `${auxId}.json`), {
      schema_version: 'qbt-exploration-commit/v1', aux_id: auxId,
      reservation_identity: { aux_id: auxId, generation: 1 } })
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
  })
  it('requires the frozen charter and auxiliary commit pointer before accepting settlement', async () => {
    const files = await fixture()
    await writeJson(join(files.runDir, 'auxiliary', auxId, 'manifest.json'), auxiliary())
    await writeSettledBundle(files.runDir)
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })

    await writeShallowCommitAuthority(files.runDir, files.policyDigest)
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    const committed = await writeCommitAuthority(files.runDir, files.policyDigest)
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    const receipt = JSON.parse(await readFile(join(files.runDir, 'auxiliary', auxId,
      'attempts', '1', 'terminal_actor_receipt.json'), 'utf8'))
    const reservationDigest = await writeSettledReservation(files.runDir, receipt)
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    const pointerPath = join(files.runDir, 'exploration', 'commits', `${auxId}.json`)
    const pointer = JSON.parse(await readFile(pointerPath, 'utf8'))
    await writeJson(pointerPath, { ...pointer, reservation_identity: {
      ...pointer.reservation_identity, reservation_digest: sha('f') } })
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    await writeJson(pointerPath, { ...pointer, reservation_identity: {
      ...pointer.reservation_identity, reservation_digest: reservationDigest } })
    for (const policy of [{ ...files.policy, run_id: 'other-run' },
      { ...files.policy, plan_digest: 'other-plan' },
      { ...files.policy, manifest_digest: sha('f') }]) {
      await expect(exactExplorationCommitAuthority({ runDir: files.runDir, auxId,
        generation: '1', manifest: committed.frozenAuxiliary,
        policyDigest: files.policyDigest, policy, receipt })).resolves.toBe(false)
    }
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .resolves.toMatchObject({ state: 'disabled', epoch: 3 })
  })
  it('lets the exploration commit pointer dominate a rewritten non-exploration subtype', async () => {
    const files = await fixture()
    await writeJson(join(files.runDir, 'auxiliary', auxId, 'manifest.json'), auxiliary())
    await writeSettledBundle(files.runDir)
    await writeCommitAuthority(files.runDir, files.policyDigest)
    const receipt = JSON.parse(await readFile(join(files.runDir, 'auxiliary', auxId,
      'attempts', '1', 'terminal_actor_receipt.json'), 'utf8'))
    await writeSettledReservation(files.runDir, receipt)
    await writeJson(join(files.runDir, 'auxiliary', auxId, 'manifest.json'), {
      ...auxiliary(), subtype: 'readiness' })

    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
  })
  it('treats an existing JSON null exploration pointer as present', async () => {
    const files = await fixture()
    await writeJson(join(files.runDir, 'auxiliary', auxId, 'manifest.json'), {
      ...auxiliary(), subtype: 'readiness' })
    await writeJson(join(files.runDir, 'exploration', 'commits', `${auxId}.json`), null)

    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
  })
})

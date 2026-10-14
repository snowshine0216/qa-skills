import { appendFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import {
  assertExplorationAdmission,
  readExplorationAdmissionControl,
  setExplorationAdmission,
} from '../../lib/exploration/admissionControl.mjs'
import {
  commitExecutionPolicy,
} from '../../lib/execution-control/policyRepository.mjs'
import { assertUnitAdmission } from '../../lib/execution-control/scopedAdmission.mjs'

const writeJson = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)
const controlPath = (runDir) => join(runDir, 'exploration', 'admission_control.json')
const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')

async function fixture(exploration = 1) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-exploration-admission-'))
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan-1',
    units: [{ unit_id: 'planned-A' }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
    plan_digest: 'plan-1', manifest_digest: manifestDigest,
    budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: 'plan-1', manifest_digest: manifestDigest,
    bindings: [{ unit_id: 'planned-A', requires: [] }] }
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  return { runDir, policy, bindings, policyDigest: sha256Bytes(canonicalLeanJson(policy)) }
}

async function adopt(files, options = {}) {
  return commitExecutionPolicy({ runDir: files.runDir, policy: files.policy,
    bindings: files.bindings, publicationSource: 'operator', ...options })
}

describe('exploration admission control', () => {
  it('initializes digest-bound exploration admission on opt-in and fails closed after interrupted adoption', async () => {
    const enabled = await fixture()
    await adopt(enabled)
    expect(await readExplorationAdmissionControl(enabled.runDir, enabled.policyDigest)).toEqual({
      schema_version: 'qbt-exploration-admission-control/v1',
      state: 'enabled', epoch: 1, policy_digest: enabled.policyDigest,
    })
    await expect(assertExplorationAdmission(enabled.runDir, enabled.policyDigest))
      .resolves.toMatchObject({ state: 'enabled', epoch: 1 })

    const drainCli = spawnSync(process.execPath, [ENTRY, 'set-exploration-admission',
      enabled.runDir, '--state', 'draining'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(drainCli.status, drainCli.stderr).toBe(0)
    const drained = JSON.parse(drainCli.stdout)
    expect(drained).toMatchObject({ status: 'updated', state: 'draining', epoch: 2,
      policy_digest: enabled.policyDigest })
    expect((await adopt(enabled)).status).toBe('already_committed')
    expect((await readExplorationAdmissionControl(enabled.runDir, enabled.policyDigest)).state)
      .toBe('draining')
    await expect(assertExplorationAdmission(enabled.runDir, enabled.policyDigest))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_DRAINING' })
    await expect(assertUnitAdmission(enabled.runDir, 'planned-A')).resolves.toBeUndefined()

    const disabled = await setExplorationAdmission(enabled.runDir, 'disabled')
    expect(disabled).toMatchObject({ status: 'updated', state: 'disabled', epoch: 3 })
    const repaired = await setExplorationAdmission(enabled.runDir, 'enabled')
    expect(repaired).toMatchObject({ status: 'updated', state: 'enabled', epoch: 4 })

    const interrupted = await fixture()
    const crash = Object.assign(new Error('simulated crash after policy pointer'),
      { code: 'TEST_AFTER_POLICY_POINTER' })
    await expect(adopt(interrupted, { _afterPolicyPointer: () => { throw crash } }))
      .rejects.toBe(crash)
    expect(JSON.parse(await readFile(join(interrupted.runDir, 'context',
      'execution_policy_commit.json'), 'utf8')).policy_digest).toBe(interrupted.policyDigest)
    await expect(readFile(controlPath(interrupted.runDir), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
    expect((await adopt(interrupted)).status).toBe('already_committed')
    await expect(assertExplorationAdmission(interrupted.runDir, interrupted.policyDigest))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_UNAVAILABLE' })
    await appendFile(join(interrupted.runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', id: 'planned-A', attempt: 1,
    })}\n`)
    await expect(setExplorationAdmission(interrupted.runDir, 'enabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    await appendFile(join(interrupted.runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_end', id: 'planned-A', attempt: 1,
    })}\n`)
    expect(await setExplorationAdmission(interrupted.runDir, 'enabled')).toMatchObject({
      status: 'updated', state: 'enabled', epoch: 1,
      policy_digest: interrupted.policyDigest,
    })

    await writeFile(controlPath(interrupted.runDir), '{')
    await expect(assertExplorationAdmission(interrupted.runDir, interrupted.policyDigest))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_INVALID' })
    await expect(setExplorationAdmission(interrupted.runDir, 'enabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_INVALID' })
    expect(await readFile(controlPath(interrupted.runDir), 'utf8')).toBe('{')
    const valid = { schema_version: 'qbt-exploration-admission-control/v1',
      state: 'enabled', epoch: 1, policy_digest: interrupted.policyDigest }
    const mismatched = { ...valid, policy_digest: '0'.repeat(64) }
    await writeJson(controlPath(interrupted.runDir), mismatched)
    await expect(assertExplorationAdmission(interrupted.runDir, interrupted.policyDigest))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_POLICY_MISMATCH' })
    await expect(setExplorationAdmission(interrupted.runDir, 'enabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_POLICY_MISMATCH' })
    expect(JSON.parse(await readFile(controlPath(interrupted.runDir), 'utf8'))).toEqual(mismatched)

    const legacy = await fixture(0)
    await adopt(legacy)
    await expect(readFile(controlPath(legacy.runDir), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
    await expect(setExplorationAdmission(legacy.runDir, 'enabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_POLICY_DISABLED' })

    const automatic = await fixture()
    await commitExecutionPolicy({ runDir: automatic.runDir, policy: automatic.policy,
      bindings: automatic.bindings })
    await expect(readFile(controlPath(automatic.runDir), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
    const unknown = await fixture(2)
    await expect(adopt(unknown)).rejects.toMatchObject({ code: 'EXPLORATION_POLICY_INVALID' })
    await expect(readFile(join(unknown.runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('requires exact terminal receipts before disabling exploration', async () => {
    const files = await fixture()
    await adopt(files)
    const auxId = `aux-${'a'.repeat(64)}`
    const attemptDir = join(files.runDir, 'auxiliary', auxId, 'attempts', '1')
    await mkdir(attemptDir, { recursive: true })
    await writeJson(join(files.runDir, 'auxiliary', auxId, 'manifest.json'), {
      schema_version: 'qbt-auxiliary/v1', aux_id: auxId, subtype: 'exploration',
    })
    await writeJson(join(attemptDir, 'attempt.json'), { aux_id: auxId, generation: 1,
      schema_version: 'qbt-auxiliary-attempt/v1', status: 'reserved' })
    await setExplorationAdmission(files.runDir, 'draining')
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    const identity = dispatchIdentity({ kind: 'auxiliary', unitId: auxId, generation: 1,
      requestDigest: '1'.repeat(64) })
    await writeJson(join(attemptDir, 'terminal_actor_receipt.json'), {
      schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: auxId, generation: 2,
      outcome: 'cancelled', canonical_result_sha256: '2'.repeat(64),
      dispatch_identity: identity, screenshot_basenames: [],
    })
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    await writeJson(join(attemptDir, 'terminal_actor_receipt.json'), {
      schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: auxId, generation: 1,
      outcome: 'cancelled', canonical_result_sha256: '2'.repeat(64),
      dispatch_identity: identity, screenshot_basenames: [] })
    await appendFile(join(files.runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'object_end', id: auxId, object_name: auxId, unit_kind: 'auxiliary', attempt: 1,
    })}\n`)
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
    const result = { schema_version: 'qbt-auxiliary-result/v1', aux_id: auxId,
      generation: 1, outcome: 'cancelled', finished_at: '2026-09-24T00:00:00.000Z' }
    await writeJson(join(files.runDir, 'auxiliary', auxId, 'result.json'), result)
    await mkdir(join(files.runDir, 'dispatch'), { recursive: true })
    await writeJson(join(files.runDir, 'dispatch', 'stage_pool_requests.json'), [{
      stage: 'execution', unit_kind: 'auxiliary', unit_id: auxId, generation: 1,
      dispatch_identity: identity, manifest_path: '/run/dispatch.json',
    }])
    await writeJson(join(attemptDir, 'attempt.json'), { aux_id: auxId, generation: 1,
      schema_version: 'qbt-auxiliary-attempt/v1', status: 'dispatched',
      actor: { subagent: 'qa-scenario-executor', manifest_path: '/run/dispatch.json' } })
    await writeJson(join(attemptDir, 'terminal_actor_receipt.json'), {
      schema_version: 'qbt-auxiliary-terminal-receipt/v1', aux_id: auxId, generation: 1,
      outcome: 'cancelled', canonical_result_sha256: sha256Bytes(canonicalLeanJson(result)),
      finished_at: result.finished_at, dispatch_identity: identity, screenshot_basenames: [],
      actor: { subagent: 'qa-scenario-executor', manifest_path: '/run/dispatch.json' } })
    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
  })

  it('disables drained exploration while required planned work remains active', async () => {
    const files = await fixture()
    await adopt(files)
    await setExplorationAdmission(files.runDir, 'draining')
    await appendFile(join(files.runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', id: 'planned-A', attempt: 1,
    })}\n`)

    await expect(setExplorationAdmission(files.runDir, 'disabled'))
      .resolves.toMatchObject({ state: 'disabled', epoch: 3 })
  })
})

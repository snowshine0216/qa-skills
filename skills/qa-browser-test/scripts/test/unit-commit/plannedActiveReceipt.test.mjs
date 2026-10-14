import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitUnit } from '../../lib/unit-commit/atomicUnitCommit.mjs'
import { appendEvent, readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { reconcileFromDisk } from '../../lib/unit-commit/reconciler.mjs'
import { withCommitLock } from '../../lib/unit-commit/commitLock.mjs'
import { installObjectsManifest, readObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { commitPlannedActiveReceipt, freezePlannedResult, readExactTerminalEvent,
  readOrRepairPlannedReceipt, readVerifiedPlannedReceipt } from '../../lib/unit-commit/plannedActiveReceipt.mjs'
const result = (overrides = {}) => ({
  scenario_id: 'planned-A', status: 'pass', steps_total: 1, steps_pass: 1,
  started_at: '2026-09-24T00:00:00.000Z', completed_at: '2026-09-24T01:00:00.000Z', ...overrides,
})
async function seedLegacyCommit(runDir, id = 'planned-A', value = result({ scenario_id: id })) {
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'run-1' }))
  await mkdir(join(runDir, 'scenarios', id), { recursive: true })
  await writeFile(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify(value))
  await writeFile(join(runDir, `spawn_manifest_exec_${id}.json`), JSON.stringify({
    requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: {
      label: `execute-${id}`, task: 'x'.repeat(40),
      output_file: join(runDir, 'scenarios', id, 'result.json'),
    }, env: { QA_BROWSER_UNIT_ID: id } } }],
  }))
}
async function seedTask(runDir, ids) {
  await writeFile(join(runDir, 'task.json'), canonicalLeanJson({ run_id: 'run-1', stages: {},
    scenarios: ids.map((id) => ({ id, status: 'pending', steps_pass: 0, steps_total: 1 })) }))
}
describe('planned active commit authority', () => {
  it('freezes the final result before an exact digest-bearing terminal event and receipt', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-receipt-'))
    const frozen = await freezePlannedResult({
      runDir, kind: 'scenario', unitId: 'planned-A', generation: 1, result: result(),
    })
    const event = { kind: 'scenario_end', stage: 'execution', attempt: 1,
      id: 'planned-A', scenario_id: 'planned-A', status: 'pass',
      timestamp: result().completed_at, canonical_result_sha256: frozen.resultDigest }
    await appendEvent(runDir, event)
    const exact = await readExactTerminalEvent({
      runDir, kind: 'scenario', unitId: 'planned-A', generation: 1,
      resultDigest: frozen.resultDigest,
    })
    const receipt = await commitPlannedActiveReceipt({
      runDir, kind: 'scenario', unitId: 'planned-A', generation: 1,
      frozenResult: frozen.result, resultDigest: frozen.resultDigest, terminalEvent: exact,
      meta: { timing_source: 'orchestrator_span' },
    })
    expect(await readFile(frozen.path, 'utf8')).toBe(canonicalLeanJson(result()))
    expect(receipt).toMatchObject({ schema_version: 'qbt-planned-active-receipt/v1',
      kind: 'scenario', unit_id: 'planned-A', generation: 1,
      frozen_result_sha256: frozen.resultDigest,
      terminal_event_sha256: sha256Bytes(canonicalLeanJson(event)),
      timing_source: 'executor_span', duration_ms: 3_600_000,
      receipt_digest: expect.stringMatching(/^[a-f0-9]{64}$/) })
    await expect(freezePlannedResult({ runDir, kind: 'scenario', unitId: 'planned-A',
      generation: 1, result: result({ status: 'fail' }) }))
      .rejects.toMatchObject({ code: 'PLANNED_RESULT_CONFLICT' })
  })
  it('rejects a digestless same-key terminal event instead of accepting logger idempotence', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-event-'))
    const frozen = await freezePlannedResult({
      runDir, kind: 'scenario', unitId: 'planned-A', generation: 1, result: result(),
    })
    await appendEvent(runDir, { kind: 'scenario_end', stage: 'execution', attempt: 1,
      id: 'planned-A', scenario_id: 'planned-A', status: 'pass',
      timestamp: result().completed_at })
    await expect(readExactTerminalEvent({ runDir, kind: 'scenario', unitId: 'planned-A',
      generation: 1, resultDigest: frozen.resultDigest }))
      .rejects.toMatchObject({ code: 'PLANNED_TERMINAL_EVENT_INVALID' })
  })
  it('repairs a crash after the frozen result and exact event without changing either', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-repair-'))
    const frozen = await freezePlannedResult({
      runDir, kind: 'scenario', unitId: 'planned-A', generation: 1, result: result(),
    })
    await appendEvent(runDir, { kind: 'scenario_end', stage: 'execution', attempt: 1,
      id: 'planned-A', scenario_id: 'planned-A', status: 'pass',
      timestamp: result().completed_at, canonical_result_sha256: frozen.resultDigest })
    await mkdir(join(runDir, 'scenarios', 'planned-A'), { recursive: true })
    await writeFile(join(runDir, 'scenarios', 'planned-A', 'meta.json'),
      canonicalLeanJson({ attempt: 1, timing_source: 'orchestrator_span' }))
    const before = await readFile(frozen.path, 'utf8')
    const repaired = await readOrRepairPlannedReceipt({
      runDir, kind: 'scenario', unitId: 'planned-A', generation: 1,
    })
    expect(repaired).toMatchObject({ timing_source: 'executor_span', duration_ms: 3_600_000 })
    expect(await readFile(frozen.path, 'utf8')).toBe(before)
    await expect(readOrRepairPlannedReceipt({ runDir, kind: 'scenario',
      unitId: 'planned-A', generation: 1 })).resolves.toEqual(repaired)
    await expect(readVerifiedPlannedReceipt({ runDir, kind: 'scenario',
      unitId: 'planned-A', generation: 1, expectedReceiptDigest: 'f'.repeat(64) }))
      .rejects.toMatchObject({ code: 'PLANNED_ACTIVE_RECEIPT_INVALID' })
  })
  it('holds a digest-bearing terminal event when its frozen result is missing', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-missing-result-'))
    await appendEvent(runDir, { kind: 'scenario_end', stage: 'execution', attempt: 1,
      id: 'planned-A', scenario_id: 'planned-A', status: 'pass',
      timestamp: result().completed_at, canonical_result_sha256: 'a'.repeat(64) })
    await expect(readOrRepairPlannedReceipt({ runDir, kind: 'scenario',
      unitId: 'planned-A', generation: 1 }))
      .rejects.toMatchObject({ code: 'PLANNED_RESULT_REPAIR_UNPROVEN' })
  })
  it('commits only the active unit while sibling task and object results remain pending', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-sibling-'))
    await seedLegacyCommit(runDir, 'planned-A')
    await seedLegacyCommit(runDir, 'planned-B', result({ scenario_id: 'planned-B' }))
    await seedTask(runDir, ['planned-A', 'planned-B'])
    await installObjectsManifest(runDir, { strategy_objects: [{ name: 'object-B', status: 'pending' }],
      standalone_files: [] }, { expectedFormat: 'missing' })
    await mkdir(join(runDir, 'objects', 'object-B'), { recursive: true })
    await writeFile(join(runDir, 'objects', 'object-B', 'result.json'), canonicalLeanJson({
      object_name: 'object-B', status: 'created', started_at: result().started_at,
      completed_at: result().completed_at,
    }))
    await commitUnit({ runDir, kind: 'scenario', unitId: 'planned-A', generation: 1 })
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    expect(task.scenarios.map(({ id, status }) => ({ id, status }))).toEqual([
      { id: 'planned-A', status: 'pass' }, { id: 'planned-B', status: 'pending' },
    ])
    expect((await readObjectsManifest(runDir)).strategy_objects[0].status).toBe('pending')
    expect((await readEvents(runDir)).filter((event) => event.kind === 'scenario_end')
      .map((event) => event.id)).toEqual(['planned-A'])
    await commitUnit({ runDir, kind: 'scenario', unitId: 'planned-B', generation: 1 })
    const endings = (await readEvents(runDir)).filter((event) => event.kind === 'scenario_end')
    expect(endings).toHaveLength(2)
    expect(endings.every((event) => /^[a-f0-9]{64}$/.test(event.canonical_result_sha256))).toBe(true)
    expect(JSON.parse(await readFile(join(runDir, 'scenarios', 'planned-B', 'attempts', '1',
      'planned_active_receipt.json'), 'utf8')).unit_id).toBe('planned-B')
  })
  it('external reconcile leaves direct raw output pending until exact commit succeeds', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-direct-'))
    await seedLegacyCommit(runDir)
    await seedTask(runDir, ['planned-A'])
    await reconcileFromDisk(runDir)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')).scenarios[0].status)
      .toBe('pending')
    expect(await readEvents(runDir)).toHaveLength(0)
    await expect(commitUnit({ runDir, kind: 'scenario', unitId: 'planned-A', generation: 1 }))
      .resolves.toBeDefined()
  })
  it('does not promote changed raw bytes over an older verified generation', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-changed-'))
    await seedLegacyCommit(runDir)
    await seedTask(runDir, ['planned-A'])
    await commitUnit({ runDir, kind: 'scenario', unitId: 'planned-A', generation: 1 })
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    await writeFile(join(runDir, 'task.json'), canonicalLeanJson({ ...task,
      scenarios: [{ ...task.scenarios[0], status: 'pending' }] }))
    await writeFile(join(runDir, 'scenarios', 'planned-A', 'result.json'),
      canonicalLeanJson(result({ status: 'fail', steps_pass: 0 })))
    await reconcileFromDisk(runDir)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')).scenarios[0].status)
      .toBe('pending')
  })
  it('does not promote a forged digest event without frozen result and receipt', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-forged-'))
    await seedLegacyCommit(runDir)
    await seedTask(runDir, ['planned-A'])
    const digest = sha256Bytes(canonicalLeanJson(result()))
    await appendEvent(runDir, { kind: 'scenario_end', stage: 'execution', attempt: 1,
      id: 'planned-A', scenario_id: 'planned-A', status: 'pass',
      timestamp: result().completed_at, canonical_result_sha256: digest })
    await expect(reconcileFromDisk(runDir)).rejects.toMatchObject({
      code: 'PLANNED_RESULT_REPAIR_UNPROVEN',
    })
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')).scenarios[0].status)
      .toBe('pending')
  })
  it('rejects wrong-run and expired claims before scoped reconciliation', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-claim-'))
    const otherRun = await mkdtemp(join(tmpdir(), 'qbt-planned-other-'))
    const activeUnit = { kind: 'scenario', unitId: 'planned-A', generation: 1 }
    await expect(reconcileFromDisk(runDir, { activeUnit })).rejects.toMatchObject({
      code: 'RECONCILE_ACTIVE_UNIT_CLAIM_REQUIRED',
    })
    let expired
    await withCommitLock(runDir, async (claim) => { expired = claim })
    await expect(reconcileFromDisk(runDir, { commitClaim: expired, activeUnit }))
      .rejects.toMatchObject({ code: 'COMMIT_CLAIM_EXPIRED' })
    await withCommitLock(runDir, async (claim) => {
      await expect(reconcileFromDisk(otherRun, { commitClaim: claim, activeUnit }))
        .rejects.toMatchObject({ code: 'COMMIT_CLAIM_WRONG_RUN' })
    })
  })
  it('keeps task pending when planned receipt publication conflicts', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-planned-receipt-conflict-'))
    await seedLegacyCommit(runDir)
    await seedTask(runDir, ['planned-A'])
    const attemptDir = join(runDir, 'scenarios', 'planned-A', 'attempts', '1')
    await mkdir(attemptDir, { recursive: true })
    await writeFile(join(attemptDir, 'planned_active_receipt.json'), canonicalLeanJson({ forged: true }))
    await expect(commitUnit({ runDir, kind: 'scenario', unitId: 'planned-A', generation: 1 }))
      .rejects.toMatchObject({ code: 'PLANNED_ACTIVE_RECEIPT_CONFLICT' })
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')).scenarios[0].status)
      .toBe('pending')
  })
})

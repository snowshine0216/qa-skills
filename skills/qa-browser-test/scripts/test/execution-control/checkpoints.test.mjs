import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { buildLiveProgress } from '../../lib/execution-control/liveProgress.mjs'
import { evaluateScopedAdmission } from '../../lib/execution-control/scopedAdmission.mjs'

const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const FOUR_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 4 + 5000
const THREE_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 3 + 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + 5000
const json = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)

async function checkpointFixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-checkpoint-'))
  await mkdir(join(runDir, 'evidence'), { recursive: true })
  await json(join(runDir, 'run.json'), { run_id: 'run-1' })
  await json(join(runDir, 'evidence', 'failure.json'), { visible: true })
  await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({
    kind: 'scenario_start', stage: 'execution', attempt: 2, id: 'S-1', scenario_id: 'S-1',
  })}\n`)
  return { runDir, input: join(runDir, 'checkpoint-input.json') }
}

const body = (overrides = {}) => ({
  schema_version: 'qbt-observation/v1', run_id: 'run-1', unit_id: 'S-1',
  kind: 'scenario', generation: 2, sequence: 1, step_or_check_id: 'check-1',
  observation_kind: 'progress', observed_at: '2026-09-22T12:00:00.000Z',
  summary: 'Reached the first assertion', evidence_refs: ['evidence/failure.json'],
  ...overrides,
})

async function record(files, checkpoint) {
  await json(files.input, checkpoint)
  return spawnSync(process.execPath, [
    ENTRY, 'record-checkpoint', files.runDir, '--checkpoint-file', files.input,
  ], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
}

describe('checkpoint delivery', () => {
  it('accepts one current checkpoint and refuses stale or conflicting sequence evidence',
    { timeout: FOUR_SPAWN_BUDGET_MS }, async () => {
    const files = await checkpointFixture()
    const first = await record(files, body())
    expect(first.status, first.stderr).toBe(0)
    expect(JSON.parse(first.stdout).status).toBe('recorded')
    expect(JSON.parse((await record(files, body())).stdout).status).toBe('duplicate')

    const conflict = await record(files, body({ summary: 'different bytes' }))
    expect(conflict.status).toBe(1)
    expect(conflict.stderr).toContain('CHECKPOINT_SEQUENCE_CONFLICT')
    const stale = await record(files, body({ generation: 1, sequence: 2 }))
    expect(stale.status).toBe(1)
    expect(stale.stderr).toContain('CHECKPOINT_GENERATION_STALE')

    expect(JSON.parse(await readFile(join(
      files.runDir, 'scenarios', 'S-1', 'attempts', '2', 'checkpoints', '1.json',
    ), 'utf8'))).toEqual(body())
  })

  it('keeps a failure followed by a heartbeat and advances receipt only after append',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const files = await checkpointFixture()
    expect((await record(files, body())).status).toBe(0)
    expect((await record(files, body({
      sequence: 2, observation_kind: 'prerequisite_failure',
      step_or_check_id: 'fixture-ready', summary: 'Fixture is absent',
      blocker_candidate: { prerequisite_id: 'fixture-F', scope: { fixture_id: 'F', revision: '7' } },
    }))).status).toBe(0)
    expect((await record(files, body({
      sequence: 3, observation_kind: 'heartbeat', evidence_refs: [],
      step_or_check_id: 'wait', summary: 'Waiting safely',
    }))).status).toBe(0)

    const { drainCheckpoints } = await import('../../lib/execution-control/controllerRepository.mjs')
    await expect(drainCheckpoints(files.runDir, { failAfterAppend: true }))
      .rejects.toThrow('CHECKPOINT_FAULT_AFTER_APPEND')
    expect(await readFile(join(files.runDir, 'control', 'checkpoint_receipt.json'), 'utf8')
      .catch(() => ''))
      .not.toContain('"highest_contiguous_sequence":3')

    const drained = await drainCheckpoints(files.runDir)
    expect(drained.receipt.highest_contiguous_sequence).toBe(3)
    expect(drained.active_blockers).toHaveLength(1)
    expect(drained.active_blockers[0].prerequisite_id).toBe('fixture-F')
    const events = (await readFile(join(files.runDir, 'control', 'events.jsonl'), 'utf8'))
      .trim().split('\n').map(JSON.parse)
    expect(events.filter((event) => event.sequence === 2)).toHaveLength(1)
    expect(events.at(-1).observation_kind).toBe('heartbeat')
    const attemptDir = join(files.runDir, 'scenarios', 'S-1', 'attempts', '2')
    expect(JSON.parse(await readFile(join(attemptDir, 'checkpoint_receipt.json'), 'utf8')))
      .toMatchObject({ generation: 2, highest_contiguous_sequence: 3 })
    expect(JSON.parse(await readFile(join(attemptDir, 'control_response.json'), 'utf8')))
      .toMatchObject({ generation: 2, decision_sequence: 1, decision: 'continue' })
  })

  it('persists only an acknowledgement matching the current decision identity',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const files = await checkpointFixture()
    expect((await record(files, body())).status).toBe(0)
    const { drainCheckpoints } = await import('../../lib/execution-control/controllerRepository.mjs')
    await drainCheckpoints(files.runDir)
    const attemptDir = join(files.runDir, 'scenarios', 'S-1', 'attempts', '2')
    const response = JSON.parse(await readFile(join(attemptDir, 'control_response.json'), 'utf8'))
    const ackFile = join(files.runDir, 'ack.json')
    const invoke = () => spawnSync(process.execPath, [ENTRY, 'ack-control', files.runDir,
      '--ack-file', ackFile], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    const ack = { run_id: 'run-1', unit_id: 'S-1', kind: 'scenario', generation: 2,
      decision_id: 'stale', decision_sequence: response.decision_sequence, safe_stop: false }
    await json(ackFile, ack)
    expect(invoke().stderr).toContain('CONTROL_ACK_STALE')
    await json(ackFile, { ...ack, decision_id: response.decision_id })
    expect(invoke().status).toBe(0)
    expect(JSON.parse(await readFile(join(attemptDir, 'control_acks', '1.json'), 'utf8')).decision_id)
      .toBe(response.decision_id)
  })

  it('fails closed when run identity authority is missing', async () => {
    const files = await checkpointFixture()
    const { rm } = await import('node:fs/promises')
    await rm(join(files.runDir, 'run.json'))

    const result = await record(files, body())

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('CHECKPOINT_RUN_AUTHORITY_MISSING')
  })

  it('rejects cross-unit prerequisite forgery and derives held units from frozen bindings',
    { timeout: TWO_SPAWN_BUDGET_MS }, async () => {
    const files = await checkpointFixture()
    const scopeX = { environment_build: 'env@1', surface: 'library', capability_id: 'X' }
    const scopeC = { environment_build: 'env@1', surface: 'library', capability_id: 'C' }
    const manifest = { coverage_contract_version: 3, plan_sha256: 'plan', units: ['S-1', 'S-2', 'S-3'] }
    const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
    await json(join(files.runDir, 'coverage_execution_manifest.json'), manifest)
    await writeFile(join(files.runDir, 'events.jsonl'), '')
    const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan',
      manifest_digest: manifestDigest, bindings: [
        { unit_id: 'S-1', requires: [{ prerequisite_id: 'X', scope: scopeX, cause: 'fixture_absent' }] },
        { unit_id: 'S-2', requires: [{ prerequisite_id: 'C', scope: scopeC, cause: 'auth_denied' }] },
        { unit_id: 'S-3', requires: [{ prerequisite_id: 'X', scope: scopeX, cause: 'fixture_absent' }] },
      ] }
    await commitExecutionPolicy({ runDir: files.runDir,
      policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
        plan_digest: 'plan', manifest_digest: manifestDigest }, bindings })
    await writeFile(join(files.runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', attempt: 2, id: 'S-1', scenario_id: 'S-1',
    })}\n`)
    const forged = await record(files, body({ observation_kind: 'prerequisite_failure',
      source_fingerprint: manifestDigest, blocker_candidate: {
        prerequisite_id: 'C', scope: scopeC, cause: 'auth_denied', reset_epoch: 'epoch-1',
        derived_hold_ids: ['S-2'],
      } }))
    expect(forged.status).toBe(1)
    expect(forged.stderr).toContain('CHECKPOINT_PREREQUISITE_AUTHORITY_INVALID')

    const accepted = await record(files, body({ observation_kind: 'prerequisite_failure',
      source_fingerprint: manifestDigest, blocker_candidate: {
        prerequisite_id: 'X', scope: scopeX, cause: 'fixture_absent', reset_epoch: 'epoch-1',
        derived_hold_ids: ['FORGED'],
      } }))
    expect(accepted.status, accepted.stderr).toBe(0)
    const { drainCheckpoints } = await import('../../lib/execution-control/controllerRepository.mjs')
    const drained = await drainCheckpoints(files.runDir)
    const checkpoint = drained.active_blockers[0]
    expect(checkpoint.derived_hold_ids).toEqual(['S-1', 'S-3'])
    const events = [{ observation_kind: 'prerequisite_failure', run_id: 'run-1', unit_id: 'S-1',
      evidence_refs: ['evidence/failure.json'], blocker_candidate: checkpoint }]
    expect(evaluateScopedAdmission({ units: bindings.bindings.map((entry) => ({
      id: entry.unit_id, requires: entry.requires,
    })), events }).held.map((entry) => entry.id)).toEqual(['S-1', 'S-3'])
    expect(buildLiveProgress({ now: '2026-09-22T12:00:01.000Z', runId: 'run-1', version: 3,
      policyMode: 'enforce',
      manifest: { coverage_contract_version: 3, units: bindings.bindings.map((entry) => ({
        unit_id: entry.unit_id,
      })) }, journal: { events: [] }, blockers: [{ blocker_id: 'B', state: 'confirmed',
        derived_hold_ids: checkpoint.derived_hold_ids }],
      observations: events, ticks: [] }).coverage.units.held_unattempted).toBe(2)
  })
})

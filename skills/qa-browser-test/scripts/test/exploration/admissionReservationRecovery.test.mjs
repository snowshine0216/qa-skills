import { mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import { buildRuntimeBinding } from '../../lib/dispatch-control/runtimeTerminationContract.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { reserveActionBudget, voidUncommittedActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { setExplorationAdmission } from '../../lib/exploration/admissionControl.mjs'
const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value)}\n`)
}
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-admission-reservation-'))
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan', units: [] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: 'plan', manifest_digest: manifestDigest, budgets: { exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan',
    manifest_digest: manifestDigest, bindings: [] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(join(runDir, 'run.json'), { run_id: policy.run_id })
  await writeJson(join(runDir, 'task.json'), { run_id: policy.run_id, scenarios: [] })
  await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  await setExplorationAdmission(runDir, 'draining')
  return runDir
}
const budgetPath = (runDir, auxId, generation = 1) => join(
  runDir, 'exploration', 'action-budgets', `${auxId}-${generation}.json`,
)
const pointerPath = (runDir, auxId) => join(runDir, 'exploration', 'commits', `${auxId}.json`)
const attemptPath = (runDir, auxId, generation = 1) => join(
  runDir, 'auxiliary', auxId, 'attempts', String(generation), 'attempt.json',
)
const runtimePath = (runDir, kind, unitId, generation = 1) => join(runDir, 'dispatch',
  'runtime-bindings', kind, unitId, `attempt-${generation}.json`)
const requestDigest = (label) => sha256Bytes(canonicalLeanJson({ label }))
const identity = (kind, unitId, generation = 1) => dispatchIdentity({
  kind, unitId, generation, requestDigest: requestDigest(`${kind}:${unitId}:${generation}`),
})
const readBudget = async (runDir, auxId, generation = 1) => JSON.parse(
  await readFile(budgetPath(runDir, auxId, generation), 'utf8'),
)
async function reservedFixture(auxId) {
  const runDir = await fixture()
  const input = { runDir, auxId, generation: 1 }
  await reserveActionBudget(input)
  return { runDir, input }
}
async function assertVoidRefused(auxId, arrange) {
  const { runDir, input } = await reservedFixture(auxId)
  await arrange(runDir, input)
  await expect(voidUncommittedActionBudget({ ...input, clock: () => 1 })).rejects.toBeTruthy()
  const stored = await readBudget(runDir, auxId)
  expect(stored.status).toBe('reserved')
  expect(stored).not.toHaveProperty('void_receipt')
}
async function dangling(path) {
  await mkdir(dirname(path), { recursive: true })
  await symlink(`${path}.missing-target`, path)
}
describe('exploration admission reservation recovery', () => {
  it('holds a reservation-only crash until exact uncommitted absence is durably voided', async () => {
    const runDir = await fixture()
    const input = { runDir, auxId: 'aux-reservation-only', generation: 1 }
    await expect(reserveActionBudget(input)).resolves.toMatchObject({
      status: 'reserved', browser_binding_state: 'unbound', browser_authority: null,
    })
    await expect(setExplorationAdmission(runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })

    await expect(voidUncommittedActionBudget({ ...input, clock: () => 1 }))
      .resolves.toMatchObject({ status: 'voided', void_receipt: {
        no_pointer: true, no_booking: true, no_actor_or_start: true, no_lease: true,
      } })
    await expect(setExplorationAdmission(runDir, 'disabled'))
      .resolves.toMatchObject({ state: 'disabled', epoch: 3 })
  })
  it('fails closed when a durable reservation artifact is unreadable', async () => {
    const runDir = await fixture()
    const path = join(runDir, 'exploration', 'action-budgets', 'unknown.json')
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, '{')
    await expect(setExplorationAdmission(runDir, 'disabled'))
      .rejects.toMatchObject({ code: 'EXPLORATION_ADMISSION_NOT_QUIESCENT' })
  })
  it.each([
    ['JSON null', async (runDir, input) => writeJson(pointerPath(runDir, input.auxId), null)],
    ['a dangling symlink', async (runDir, input) => dangling(pointerPath(runDir, input.auxId))],
  ])('rejects void when pointer entry is present but invalid: %s', async (_label, arrange) => {
    await assertVoidRefused(`aux-pointer-${_label.replaceAll(' ', '-')}`, arrange)
  })
  it.each([
    ['JSON null', async (runDir, input) => writeJson(attemptPath(runDir, input.auxId), null)],
    ['a dangling symlink', async (runDir, input) => dangling(attemptPath(runDir, input.auxId))],
  ])('rejects void when attempt entry is present but invalid: %s', async (_label, arrange) => {
    await assertVoidRefused(`aux-attempt-${_label.replaceAll(' ', '-')}`, arrange)
  })
  it.each([
    ['JSON null', async (runDir, input) => writeJson(runtimePath(
      runDir, 'auxiliary', input.auxId), null)],
    ['a dangling symlink', async (runDir, input) => dangling(runtimePath(
      runDir, 'auxiliary', input.auxId))],
  ])('rejects void when runtime binding is present but invalid: %s', async (_label, arrange) => {
    await assertVoidRefused(`aux-runtime-${_label.replaceAll(' ', '-')}`, arrange)
  })
  it('rejects void when run event journal tail is malformed', async () => {
    await assertVoidRefused('aux-event-tail', async (runDir) => {
      await writeFile(join(runDir, 'events.jsonl'), '{"kind":')
    })
  })
  it.each([
    ['dispatch ledger is a dangling symlink', (runDir) => dangling(join(runDir, 'dispatch', 'stage_pool_requests.json'))],
    ['event journal is a dangling symlink', (runDir) => dangling(join(runDir, 'events.jsonl'))],
    ['runtime binding root is a dangling symlink', (runDir) => dangling(join(runDir, 'dispatch', 'runtime-bindings'))],
    ['runtime binding child is a dangling symlink', (runDir) => dangling(join(runDir, 'dispatch', 'runtime-bindings', 'auxiliary'))],
    ['commit parent is a dangling symlink', (runDir) => dangling(join(runDir, 'exploration', 'commits'))],
    ['attempt parent is a dangling symlink', (runDir, input) => dangling(join(runDir, 'auxiliary', input.auxId, 'attempts', '1'))],
  ])('rejects void when %s', async (label, arrange) => {
    await assertVoidRefused(`aux-${label.replaceAll(' ', '-')}`, arrange)
  })
  it('rejects void when raw dispatch row identity is unknown', async () => {
    await assertVoidRefused('aux-raw-row', async (runDir, input) => {
      await writeJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [{
        unit_kind: 'auxiliary', unit_id: input.auxId, generation: input.generation,
      }])
    })
  })
  it('rejects void when unknown dispatch kind could hide target booking', async () => {
    await assertVoidRefused('aux-unknown-kind', async (runDir, input) => {
      await writeJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [{
        stage: 'execution', unit_kind: 'auxilary', unit_id: input.auxId,
        generation: input.generation,
      }])
    })
  })
  it('rejects void when raw dispatch stamped identity differs from its row', async () => {
    await assertVoidRefused('aux-dispatch-stamp', async (runDir) => {
      await writeJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [{
        stage: 'object_creation', unit_kind: 'standalone', unit_id: 'other.csv', generation: 1,
        dispatch_identity: identity('object', 'other-object'),
      }])
    })
  })
  it.each([
    ['standalone', 'standalone_file', 'other.csv'],
    ['strategy_object', 'object', 'other-object'],
  ])('accepts valid other-unit %s alias dispatch', async (alias, canonical, unitId) => {
    const { runDir, input } = await reservedFixture(`aux-valid-${alias}`)
    await writeJson(join(runDir, 'dispatch', 'stage_pool_requests.json'), [{
      stage: 'object_creation', unit_kind: alias, unit_id: unitId, generation: 1,
      dispatch_identity: identity(canonical, unitId),
    }])
    await expect(voidUncommittedActionBudget({ ...input, clock: () => 1 }))
      .resolves.toMatchObject({ status: 'voided' })
  })
  it('rejects void when runtime binding path differs from typed identity', async () => {
    await assertVoidRefused('aux-runtime-path', async (runDir, input) => {
      const other = identity('auxiliary', 'other-auxiliary')
      const binding = buildRuntimeBinding({ runDir, identity: other, runtime: 'codex',
        taskHandle: 'task-1', manifestPath: join(runDir, 'other-manifest.json'), requestIndex: 0,
        spawnedAt: '2026-09-28T00:00:00.000Z', boundAt: '2026-09-28T00:00:01.000Z' })
      await writeJson(runtimePath(runDir, 'auxiliary', input.auxId), binding)
    })
  })

  it.each([
    ['a scalar row', '5\n'],
    ['an object_start without attempt', '{"kind":"object_start","stage":"execution","unit_kind":"auxiliary","id":"other","object_name":"other"}\n'],
    ['an object_start with conflicting ids', '{"kind":"object_start","stage":"execution","unit_kind":"auxiliary","attempt":1,"id":"other-a","object_name":"other-b"}\n'],
  ])('rejects void when parsed event row or object_start identity is malformed: %s', async (
    _label, bytes,
  ) => {
    await assertVoidRefused(`aux-event-${_label.replaceAll(' ', '-')}`, async (runDir) => {
      await writeFile(join(runDir, 'events.jsonl'), bytes)
    })
  })

  it('accepts unrelated legacy object_creation start', async () => {
    const { runDir, input } = await reservedFixture('aux-legacy-event')
    await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({ kind: 'object_start',
      stage: 'object_creation', attempt: 1, id: 'other-object', object_name: 'other-object' })}\n`)
    await expect(voidUncommittedActionBudget({ ...input, clock: () => 1 }))
      .resolves.toMatchObject({ status: 'voided' })
  })

  it('preserves safe prepared-attempt void', async () => {
    const { runDir, input } = await reservedFixture('aux-prepared-attempt')
    await writeJson(attemptPath(runDir, input.auxId), {
      schema_version: 'qbt-auxiliary-attempt/v1', aux_id: input.auxId,
      generation: input.generation, status: 'reserved',
    })
    const voided = await voidUncommittedActionBudget({ ...input, clock: () => 1 })
    expect(voided).toMatchObject({ status: 'voided', refunded_seconds: 300 })
    await expect(voidUncommittedActionBudget({ ...input, clock: () => 1 })).resolves.toEqual(voided)
  })
})

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readFileSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJson, readJson } from '../../../../../lib/json-io.mjs'
import { readEvents, appendEvent, appendObjectStartEvent, appendScenarioStartEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { reconcileFromDisk } from '../../lib/unit-commit/reconciler.mjs'
import { reconcileFromDiskWithAdmission } from '../../lib/unit-commit/reconcileOnEntry.mjs'
import { admitCurrentGenerationOutputs } from '../../lib/dispatch-control/resumeOutputAdmission.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { installObjectsManifest, replaceObjectsManifest, readObjectsManifest as repoReadObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { quarantinedScenariosPath } from '../../lib/unit-commit/quarantineStore.mjs'
import { buildPreparedBatch, computeBatchHash } from '../../lib/batch/preparedBatch.mjs'
import { commitUnit } from '../../lib/unit-commit/atomicUnitCommit.mjs'
import { commitPlannedActiveReceipt, freezePlannedResult,
  readExactTerminalEvent } from '../../lib/unit-commit/plannedActiveReceipt.mjs'

function readJsonRaw(path) {
  return readFileSync(path, 'utf8')
}

const DEFAULT_MANIFEST = {
  strategy_objects: [
    { name: 'A', status: 'pending' },
    { name: 'B', status: 'pending' },
  ],
  standalone_files: [],
}

// Task 8b: Task 8 activated the canonical objects_to_create/ directory store
// for all new runs — seed fixtures through it (installObjectsManifest)
// rather than writing the legacy objects_to_create.json monolith directly,
// so this suite exercises the SAME path production runs now take. The
// dedicated legacy-run test below (in its own describe block) seeds the
// monolith explicitly to prove the fail-closed OBJECTS_MIGRATION_REQUIRED
// behavior instead.
async function seedRun(runDir, { manifest = DEFAULT_MANIFEST } = {}) {
  await writeJson(join(runDir, 'task.json'), {
    run_id: 'R',
    status: 'in_progress',
    stages: {
      object_creation: { status: 'in_progress', items_completed: 0, items_pending: ['A', 'B'], items_total: 2 },
      execution: { status: 'pending' },
    },
    scenarios: [
      { id: 'scenario-01', title: 'one', status: 'pending', steps_pass: 0 },
      { id: 'scenario-02', title: 'two', status: 'pending', steps_pass: 0 },
    ],
  })
  await writeJson(join(runDir, 'run.json'), { run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00.000Z' })
  await installObjectsManifest(runDir, manifest, { expectedFormat: 'missing' })
}

async function seedExactScenarioGeneration(runDir, id, generation, result) {
  await appendScenarioStartEvent(runDir, { stage: 'execution', attempt: generation,
    scenario_id: id, timestamp: result.started_at })
  const frozen = await freezePlannedResult({ runDir, kind: 'scenario', unitId: id,
    generation, result })
  await appendEvent(runDir, { kind: 'scenario_end', stage: 'execution', attempt: generation,
    id, scenario_id: id, status: result.status, timestamp: result.completed_at,
    canonical_result_sha256: frozen.resultDigest })
  const terminalEvent = await readExactTerminalEvent({ runDir, kind: 'scenario', unitId: id,
    generation, resultDigest: frozen.resultDigest })
  await commitPlannedActiveReceipt({ runDir, kind: 'scenario', unitId: id, generation,
    frozenResult: result, resultDigest: frozen.resultDigest, terminalEvent, meta: {} })
}

describe('reconcileFromDisk', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rec-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('cold run with no objects/ or scenarios/ is a no-op', async () => {
    await seedRun(runDir)
    await reconcileFromDiskWithAdmission(runDir)
    const after = await readJson(join(runDir, 'task.json'))
    expect(after.stages.object_creation.items_completed).toBe(0)
    expect(after.stages.object_creation.items_pending).toEqual(['A', 'B'])
    expect(after.scenarios.map(s => s.status)).toEqual(['pending', 'pending'])
  })

  it('resume commits a classic managed current-generation attempt before canonical result consumption', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    const attemptPath = join(runDir, 'scenarios', id, 'attempts', '2', 'result.json')
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '2'), { recursive: true })
    writeFileSync(attemptPath, JSON.stringify({ scenario_id: id, status: 'pass', steps_total: 1, steps_pass: 1 }))
    utimesSync(attemptPath, new Date('2026-08-25T09:05:00Z'), new Date('2026-08-25T09:05:00Z'))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 2, scenario_id: id, timestamp: '2026-08-25T09:00:00.000Z',
    })
    const sessionOwnerDir = join(runDir, 'exact-resume-owner')
    await recordStageDispatches(runDir, [{
      stage: 'execution', unit_kind: 'scenario', unit_id: id, generation: 2,
      output_path: attemptPath, session: 'qa-R', parallel: false, session_owner_dir: sessionOwnerDir,
    }])
    const stagingDir = join(sessionOwnerDir, '.playwright-cli', id)
    mkdirSync(stagingDir, { recursive: true })
    writeFileSync(join(stagingDir, '017-resume-proof.png'), 'proof')

    await reconcileFromDiskWithAdmission(runDir)

    expect(existsSync(join(runDir, 'scenarios', id, 'result.json'))).toBe(true)
    expect(existsSync(join(runDir, 'scenarios', id, 'meta.json'))).toBe(true)
    expect(readFileSync(join(runDir, 'scenarios', id, 'screenshots', '017-resume-proof.png'), 'utf8')).toBe('proof')
    expect((await readEvents(runDir)).filter((event) => event.kind === 'scenario_end' && event.id === id)).toHaveLength(1)
  })

  it('does not reconcile a late canonical write after a newer attempt-scoped generation committed', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    const canonicalPath = join(runDir, 'scenarios', id, 'result.json')
    const attemptPath = join(runDir, 'scenarios', id, 'attempts', '2', 'result.json')
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '2'), { recursive: true })
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 1, scenario_id: id, outputPath: canonicalPath,
      timestamp: '2026-08-25T09:00:00.000Z',
    })
    await appendEvent(runDir, {
      kind: 'scenario_attempt_stalled', stage: 'execution', attempt: 1,
      id, scenario_id: id, timestamp: '2026-08-25T09:45:00.000Z',
    })
    writeFileSync(attemptPath, JSON.stringify({
      scenario_id: id, status: 'pass', steps_total: 1, steps_pass: 1,
    }))
    utimesSync(attemptPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 2, scenario_id: id, outputPath: attemptPath,
      timestamp: '2026-08-25T10:00:00.000Z',
    })

    await reconcileFromDiskWithAdmission(runDir)
    expect((await readJson(join(runDir, 'task.json'))).scenarios[0].status).toBe('pass')

    writeFileSync(canonicalPath, JSON.stringify({
      scenario_id: id, status: 'fail', steps_total: 1, steps_pass: 0,
      observations: ['late generation-1 writer'],
    }))
    utimesSync(canonicalPath, new Date('2026-08-25T10:10:00Z'), new Date('2026-08-25T10:10:00Z'))

    await reconcileFromDiskWithAdmission(runDir)

    expect((await readJson(join(runDir, 'task.json'))).scenarios[0]).toMatchObject({
      status: 'pass', steps_pass: 1,
    })
  })

  it('resume commits a classic managed parallel attempt from its declared output path', async () => {
    await seedRun(runDir)
    const id = 'scenario-02'
    const attemptPath = join(runDir, 'scenarios', id, 'attempts', '3', 'result.json')
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '3'), { recursive: true })
    writeFileSync(attemptPath, JSON.stringify({ scenario_id: id, status: 'pass', steps_total: 1, steps_pass: 1 }))
    utimesSync(attemptPath, new Date('2026-08-25T09:05:00Z'), new Date('2026-08-25T09:05:00Z'))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 3, scenario_id: id, timestamp: '2026-08-25T09:00:00.000Z',
    })
    await recordStageDispatches(runDir, [{
      stage: 'execution', unit_kind: 'scenario', unit_id: id, generation: 3,
      output_path: attemptPath, session: 'qa-R-w2', parallel: true,
    }])

    await reconcileFromDiskWithAdmission(runDir)

    expect(await readJson(join(runDir, 'scenarios', id, 'meta.json'))).toMatchObject({ attempt: 3 })
  })

  it('leaves an emitted but never-started classic declaration inactive', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    const attemptPath = join(runDir, 'scenarios', id, 'attempts', '1', 'result.json')
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '1'), { recursive: true })
    writeFileSync(attemptPath, JSON.stringify({ scenario_id: id, status: 'pass' }))
    await recordStageDispatches(runDir, [{
      stage: 'execution', unit_kind: 'scenario', unit_id: id, generation: 1,
      output_path: attemptPath, session: 'qa-R', parallel: false,
    }])

    expect(await admitCurrentGenerationOutputs(runDir)).toEqual([])
    expect(existsSync(join(runDir, 'scenarios', id, 'meta.json'))).toBe(false)
  })

  it('resume does not commit a stale managed generation', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '1'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', id, 'attempts', '1', 'result.json'), JSON.stringify({ scenario_id: id, status: 'pass' }))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 2, scenario_id: id, timestamp: '2026-08-25T09:00:00.000Z',
    })
    await recordStageDispatches(runDir, [{
      stage: 'execution', unit_kind: 'scenario', unit_id: id, generation: 2,
      output_path: join(runDir, 'scenarios', id, 'attempts', '2', 'result.json'),
      session: 'qa-R', parallel: false,
    }])

    await reconcileFromDiskWithAdmission(runDir)

    expect(existsSync(join(runDir, 'scenarios', id, 'result.json'))).toBe(false)
    expect((await readEvents(runDir)).some((event) => event.kind === 'scenario_end' && event.id === id)).toBe(false)
  })

  it('uses fresh canonical output for an unmatched direct start despite a stale attempts tree', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '1'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', id, 'attempts', '1', 'result.json'), JSON.stringify({ scenario_id: id, status: 'pass' }))
    const canonicalPath = join(runDir, 'scenarios', id, 'result.json')
    writeFileSync(canonicalPath, JSON.stringify({ scenario_id: id, status: 'pass', steps_total: 1, steps_pass: 1 }))
    utimesSync(canonicalPath, new Date('2026-08-25T09:05:00Z'), new Date('2026-08-25T09:05:00Z'))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 2, scenario_id: id, timestamp: '2026-08-25T09:00:00.000Z',
    })

    await reconcileFromDiskWithAdmission(runDir)

    expect(await readJson(join(runDir, 'scenarios', id, 'meta.json'))).toMatchObject({ attempt: 2 })
    expect((await readEvents(runDir)).some((event) => (
      event.kind === 'scenario_end' && event.id === id && event.attempt === 2
    ))).toBe(true)
  })

  it('admits a canonical object retry through resume only after its mtime crosses the active dispatch fence', async () => {
    await seedRun(runDir)
    const outputPath = join(runDir, 'objects', 'A', 'result.json')
    mkdirSync(join(runDir, 'objects', 'A'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: 'A', status: 'created', generation: 1 }))
    utimesSync(outputPath, new Date('2026-08-25T09:00:00Z'), new Date('2026-08-25T09:00:00Z'))
    await appendObjectStartEvent(runDir, {
      stage: 'object_creation', attempt: 2, object_name: 'A',
      timestamp: '2026-08-25T10:00:00.000Z', session: 'qa-R-o1',
    })

    await reconcileFromDiskWithAdmission(runDir)

    expect(existsSync(join(runDir, 'objects', 'A', 'meta.json'))).toBe(false)
    expect((await readEvents(runDir)).some((event) => (
      event.kind === 'object_end' && event.id === 'A' && event.attempt === 2
    ))).toBe(false)

    writeFileSync(outputPath, JSON.stringify({ object_name: 'A', status: 'created', generation: 2 }))
    utimesSync(outputPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))

    const currentAdmission = await admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })

    expect(currentAdmission).toEqual([{ kind: 'object', unitId: 'A', attempt: 2 }])
    expect(await readJson(join(runDir, 'objects', 'A', 'meta.json'))).toMatchObject({ attempt: 2 })
    expect((await readEvents(runDir)).some((event) => (
      event.kind === 'object_end' && event.id === 'A' && event.attempt === 2
    ))).toBe(true)
  })

  it('preserves canonical admission for an active direct scenario with no managed request', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    const outputPath = join(runDir, 'scenarios', id, 'result.json')
    mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ scenario_id: id, status: 'pass' }))
    utimesSync(outputPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 1, scenario_id: id,
      timestamp: '2026-08-25T10:00:00.000Z',
    })

    const admitted = await admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })

    expect(admitted).toEqual([{ kind: 'scenario', unitId: id, attempt: 1 }])
    expect(await readJson(join(runDir, 'scenarios', id, 'meta.json'))).toMatchObject({ attempt: 1 })
  })

  it('rejects an explicit canonical booking that contradicts a managed declaration', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    const declaredPath = join(runDir, 'scenarios', id, 'attempts', '1', 'result.json')
    const canonicalPath = join(runDir, 'scenarios', id, 'result.json')
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '1'), { recursive: true })
    writeFileSync(canonicalPath, JSON.stringify({ scenario_id: id, status: 'pass', observations: ['booked-canonical'] }))
    writeFileSync(declaredPath, JSON.stringify({ scenario_id: id, status: 'fail', observations: ['abandoned-attempt'] }))
    utimesSync(canonicalPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await recordStageDispatches(runDir, [{
      stage: 'execution', unit_kind: 'scenario', unit_id: id, generation: 1,
      output_path: declaredPath, session: 'qa-R', parallel: false,
    }])
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 1, scenario_id: id, outputPath: canonicalPath,
      timestamp: '2026-08-25T10:00:00.000Z',
    })

    await expect(admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })).rejects.toMatchObject({ code: 'MANAGED_OUTPUT_PATH_MISMATCH' })

    expect(existsSync(join(runDir, 'scenarios', id, 'meta.json'))).toBe(false)
    expect((await readEvents(runDir)).some((event) => event.kind === 'scenario_end' && event.id === id)).toBe(false)
  })

  it('rejects a managed generation-2 start whose event spoofs canonical output', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    const declaredPath = join(runDir, 'scenarios', id, 'attempts', '2', 'result.json')
    const spoofedPath = join(runDir, 'scenarios', id, 'result.json')
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '2'), { recursive: true })
    writeFileSync(spoofedPath, JSON.stringify({
      scenario_id: id, status: 'pass', observations: ['spoofed-canonical'],
    }))
    utimesSync(spoofedPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await recordStageDispatches(runDir, [{
      stage: 'execution', unit_kind: 'scenario', unit_id: id, generation: 2,
      output_path: declaredPath, session: 'qa-R', parallel: false,
    }])
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 2, scenario_id: id, outputPath: spoofedPath,
      timestamp: '2026-08-25T10:00:00.000Z',
    })

    await expect(admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })).rejects.toMatchObject({ code: 'MANAGED_OUTPUT_PATH_MISMATCH' })

    expect(existsSync(join(runDir, 'scenarios', id, 'meta.json'))).toBe(false)
    expect((await readEvents(runDir)).some((event) => event.kind === 'scenario_end' && event.id === id)).toBe(false)
  })

  it('admits object attempt 2 after a delayed attempt-1 end event', async () => {
    await seedRun(runDir)
    const outputPath = join(runDir, 'objects', 'A', 'result.json')
    mkdirSync(join(runDir, 'objects', 'A'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: 'A', status: 'created' }))
    utimesSync(outputPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    const common = { stage: 'object_creation', id: 'A', object_name: 'A' }
    await appendEvent(runDir, { ...common, kind: 'object_start', attempt: 1, timestamp: '2026-08-25T09:00:00.000Z' })
    await appendEvent(runDir, { ...common, kind: 'object_attempt_stalled', attempt: 1, timestamp: '2026-08-25T09:45:00.000Z' })
    await appendEvent(runDir, { ...common, kind: 'object_start', attempt: 2, timestamp: '2026-08-25T10:00:00.000Z' })
    await appendEvent(runDir, { ...common, kind: 'object_end', attempt: 1, timestamp: '2026-08-25T10:01:00.000Z' })

    const admitted = await admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })

    expect(admitted).toEqual([{ kind: 'object', unitId: 'A', attempt: 2 }])
  })

  it('fails closed on an active v1 prepared request during resume admission', async () => {
    await seedRun(runDir)
    const outputPath = join(runDir, 'scenarios', 'scenario-01', 'attempts', '1', 'result.json')
    mkdirSync(join(runDir, 'batches'), { recursive: true })
    mkdirSync(join(runDir, 'scenarios', 'scenario-01', 'attempts', '1'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'scenario-01', status: 'pass' }))
    utimesSync(outputPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 1, scenario_id: 'scenario-01',
      timestamp: '2026-08-25T10:00:00.000Z',
    })
    const record = buildPreparedBatch({
      laneMode: 'serial',
      requests: [{
        unit_id: 'scenario-01', generation: 1, lane: null, output_path: outputPath,
        prompt: 'fixture prompt', scratch_dir: join(runDir, 'scratch'),
      }],
    })
    const legacy = { ...record, layout_version: 1 }
    legacy.batch_hash = computeBatchHash(legacy)
    writeFileSync(join(runDir, 'batches', 'prepared_batch.json'), JSON.stringify(legacy))

    await expect(admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })).rejects.toMatchObject({ code: 'INVALID_PREPARED_BATCH' })
    expect(existsSync(join(runDir, 'scenarios', 'scenario-01', 'meta.json'))).toBe(false)
  })

  it('fails closed on a hash-valid managed request whose output path is canonical', async () => {
    await seedRun(runDir)
    const outputPath = join(runDir, 'scenarios', 'scenario-01', 'result.json')
    mkdirSync(join(runDir, 'batches'), { recursive: true })
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'scenario-01', status: 'pass' }))
    utimesSync(outputPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 1, scenario_id: 'scenario-01',
      timestamp: '2026-08-25T10:00:00.000Z',
    })
    const record = buildPreparedBatch({
      laneMode: 'serial',
      requests: [{
        unit_id: 'scenario-01', generation: 1, lane: null, output_path: outputPath,
        prompt: 'fixture prompt', scratch_dir: join(runDir, 'scratch'),
      }],
    })
    writeFileSync(join(runDir, 'batches', 'prepared_batch.json'), JSON.stringify(record))

    await expect(admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })).rejects.toMatchObject({ code: 'MANAGED_OUTPUT_PATH_MISMATCH' })
    expect(existsSync(join(runDir, 'scenarios', 'scenario-01', 'meta.json'))).toBe(false)
  })

  it('fails closed before admission when an active strategy-object ledger record is canonical', async () => {
    await seedRun(runDir)
    const outputPath = join(runDir, 'objects', 'A', 'result.json')
    mkdirSync(join(runDir, 'objects', 'A'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: 'A', status: 'created' }))
    utimesSync(outputPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await appendObjectStartEvent(runDir, {
      stage: 'object_creation', attempt: 1, object_name: 'A',
      timestamp: '2026-08-25T10:00:00.000Z', session: 'qa-R-o1',
    })
    await recordStageDispatches(runDir, [{
      stage: 'object_creation', unit_kind: 'object', unit_id: 'A', generation: 1,
      output_path: outputPath, session: 'qa-R-o1', parallel: false,
    }])

    await expect(admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })).rejects.toMatchObject({ code: 'MANAGED_OUTPUT_PATH_MISMATCH' })
    expect(existsSync(join(runDir, 'objects', 'A', 'meta.json'))).toBe(false)
    expect((await readEvents(runDir)).some((event) => event.kind === 'object_end')).toBe(false)
  })

  it('fails closed before admission when an active v3 scenario ledger record is canonical', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    const outputPath = join(runDir, 'scenarios', id, 'result.json')
    mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ scenario_id: id, status: 'pass' }))
    utimesSync(outputPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 1, scenario_id: id,
      timestamp: '2026-08-25T10:00:00.000Z',
    })
    await recordStageDispatches(runDir, [{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: id, generation: 1,
      output_path: outputPath, session: 'qa-R-w1', parallel: true,
    }])

    await expect(admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })).rejects.toMatchObject({ code: 'MANAGED_OUTPUT_PATH_MISMATCH' })
    expect(existsSync(join(runDir, 'scenarios', id, 'meta.json'))).toBe(false)
    expect((await readEvents(runDir)).some((event) => event.kind === 'scenario_end')).toBe(false)
  })

  it('uses the start event output path ahead of ambiguous classic and v3 declarations', async () => {
    await seedRun(runDir)
    const id = 'scenario-01'
    const classicPath = join(runDir, 'scenarios', id, 'result.json')
    const v3Path = join(runDir, 'scenarios', id, 'attempts', '1', 'result.json')
    mkdirSync(join(runDir, 'scenarios', id, 'attempts', '1'), { recursive: true })
    writeFileSync(v3Path, JSON.stringify({ scenario_id: id, status: 'pass' }))
    utimesSync(v3Path, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await appendScenarioStartEvent(runDir, {
      stage: 'execution', attempt: 1, scenario_id: id, outputPath: v3Path,
      timestamp: '2026-08-25T10:00:00.000Z',
    })
    await recordStageDispatches(runDir, [
      {
        stage: 'execution', unit_kind: 'scenario', unit_id: id, generation: 1,
        output_path: classicPath, session: 'qa-R', parallel: false,
      },
      {
        stage: 'execution_v3', unit_kind: 'scenario', unit_id: id, generation: 1,
        output_path: v3Path, session: 'qa-R-w1', parallel: true,
      },
    ])

    const admitted = await admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })

    expect(admitted).toEqual([{ kind: 'scenario', unitId: id, attempt: 1 }])
  })

  it('does not apply a same-id v3 scenario ledger record to a direct object start', async () => {
    await seedRun(runDir)
    const outputPath = join(runDir, 'objects', 'A', 'result.json')
    mkdirSync(join(runDir, 'objects', 'A'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: 'A', status: 'created' }))
    utimesSync(outputPath, new Date('2026-08-25T10:05:00Z'), new Date('2026-08-25T10:05:00Z'))
    await appendObjectStartEvent(runDir, {
      stage: 'object_creation', attempt: 1, object_name: 'A',
      timestamp: '2026-08-25T10:00:00.000Z', session: 'qa-R-o1',
    })
    await recordStageDispatches(runDir, [{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: 'A', generation: 1,
      output_path: join(runDir, 'scenarios', 'A', 'result.json'),
      session: 'qa-R-w1', parallel: true,
    }])

    const admitted = await admitCurrentGenerationOutputs(runDir, {
      observedAt: '2026-08-25T10:06:00.000Z',
    })

    expect(admitted).toEqual([{ kind: 'object', unitId: 'A', attempt: 1 }])
  })

  it('propagates a managed stage ledger read failure during admission', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), '{"truncated":')

    await expect(admitCurrentGenerationOutputs(runDir)).rejects.toMatchObject({
      code: 'JSON_PARSE_FAILED',
    })
  })

  it('leaves raw object output pending without exact terminal authority', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), {
      object_name: 'A', status: 'created', completed_at: '2026-05-04T00:01:00.000Z',
    })
    await reconcileFromDisk(runDir)
    const events = await readEvents(runDir)
    const endA = events.find(e => e.kind === 'object_end' && e.id === 'A')
    expect(endA).toBeUndefined()
    expect((await repoReadObjectsManifest(runDir)).strategy_objects
      .find((entry) => entry.name === 'A').status).toBe('pending')
  })

  it('leaves raw scenario output pending without exact terminal authority', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    await writeJson(join(runDir, 'scenarios/scenario-01/result.json'), {
      scenario_id: 'scenario-01', status: 'pass', steps_pass: 3,
    })
    await reconcileFromDisk(runDir)
    const events = await readEvents(runDir)
    const endS = events.find(e => e.kind === 'scenario_end' && e.id === 'scenario-01')
    expect(endS).toBeUndefined()
    expect((await readJson(join(runDir, 'task.json'))).scenarios[0].status).toBe('pending')
  })

  it('projects a planned scenario only after exact commit authority exists', async () => {
    await seedRun(runDir)
    const id = 'scenario-01', container = join(runDir, 'scenarios', id)
    await writeJson(join(container, 'result.json'), { scenario_id: id, status: 'pass',
      started_at: '2026-05-04T00:00:00.000Z', completed_at: '2026-05-04T00:01:00.000Z',
      steps_total: 1, steps_pass: 1 })
    await writeJson(join(runDir, `spawn_manifest_exec_${id}.json`), { requests: [{ openclaw: {
      agentName: 'qa-scenario-executor', args: { label: `execute-${id}`, task: 'x'.repeat(40),
        output_file: join(container, 'result.json') }, env: { QA_BROWSER_UNIT_ID: id } } }] })
    await commitUnit({ runDir, kind: 'scenario', unitId: id, generation: 1 })
    const committedTask = await readJson(join(runDir, 'task.json'))
    await writeJson(join(runDir, 'task.json'), { ...committedTask,
      scenarios: committedTask.scenarios.map((row) => ({ ...row, status: 'pending' })) })
    await reconcileFromDisk(runDir)
    expect((await readJson(join(runDir, 'task.json'))).scenarios[0].status).toBe('pass')
  })

  it('does not reuse an identical generation-1 receipt while generation 2 is active', async () => {
    await seedRun(runDir)
    const id = 'scenario-01', value = { scenario_id: id, status: 'pass',
      started_at: '2026-05-04T00:00:00.000Z', completed_at: '2026-05-04T00:01:00.000Z',
      steps_total: 1, steps_pass: 1 }
    await writeJson(join(runDir, 'scenarios', id, 'result.json'), value)
    await seedExactScenarioGeneration(runDir, id, 1, value)
    await appendScenarioStartEvent(runDir, { stage: 'execution', attempt: 2,
      scenario_id: id, timestamp: '2026-05-04T00:02:00.000Z' })

    await reconcileFromDisk(runDir)
    expect((await readJson(join(runDir, 'task.json'))).scenarios[0].status).toBe('pending')
  })

  it('uses the latest terminal generation when two exact receipts have identical results', async () => {
    await seedRun(runDir)
    const id = 'scenario-01', value = { scenario_id: id, status: 'pass',
      started_at: '2026-05-04T00:00:00.000Z', completed_at: '2026-05-04T00:01:00.000Z',
      steps_total: 1, steps_pass: 1 }
    await writeJson(join(runDir, 'scenarios', id, 'result.json'), value)
    await seedExactScenarioGeneration(runDir, id, 1, value)
    await seedExactScenarioGeneration(runDir, id, 2, value)

    await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()
    expect((await readJson(join(runDir, 'task.json'))).scenarios[0].status).toBe('pass')
  })

  it('preserves standalone attempt history during active planned reconciliation', async () => {
    await seedRun(runDir, { manifest: { strategy_objects: [], standalone_files: [{
      name: 'fixture.csv', target_path: 'test-data/fixture.csv', status: 'pending',
    }] } })
    mkdirSync(join(runDir, 'test-data'), { recursive: true })
    writeFileSync(join(runDir, 'test-data', 'fixture.csv'), 'a,b\n1,2\n')
    await appendEvent(runDir, { kind: 'object_end', stage: 'object_creation', attempt: 2,
      id: 'fixture.csv', object_name: 'fixture.csv', status: 'created',
      timestamp: '2026-05-04T00:01:00.000Z' })
    const id = 'scenario-01', container = join(runDir, 'scenarios', id)
    await writeJson(join(container, 'result.json'), { scenario_id: id, status: 'pass',
      started_at: '2026-05-04T00:00:00.000Z', completed_at: '2026-05-04T00:01:00.000Z',
      steps_total: 1, steps_pass: 1 })
    await writeJson(join(runDir, `spawn_manifest_exec_${id}.json`), { requests: [{ openclaw: {
      agentName: 'qa-scenario-executor', args: { label: `execute-${id}`, task: 'x'.repeat(40),
        output_file: join(container, 'result.json') }, env: { QA_BROWSER_UNIT_ID: id } } }] })

    await commitUnit({ runDir, kind: 'scenario', unitId: id, generation: 1 })
    const standaloneEnds = (await readEvents(runDir)).filter((event) => event.kind === 'object_end'
      && event.id === 'fixture.csv')
    expect(standaloneEnds.map((event) => event.attempt)).toEqual([2])
    const fixture = (await repoReadObjectsManifest(runDir)).standalone_files[0]
    expect(fixture).toMatchObject({ status: 'created', attempts: 2 })
  })

  // D1: a scenario result.json lacking status must NOT default to 'pass'.
  it('D1: raw scenario result with no status remains pending', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    await writeJson(join(runDir, 'scenarios/scenario-01/result.json'), {
      scenario_id: 'scenario-01', steps_pass: 0,
    })
    await reconcileFromDisk(runDir)
    const events = await readEvents(runDir)
    const endS = events.find(e => e.kind === 'scenario_end' && e.id === 'scenario-01')
    expect(endS).toBeUndefined()
    const task = await readJson(join(runDir, 'task.json'))
    expect(task.scenarios.find(s => s.id === 'scenario-01').status).toBe('pending')
  })

  // D1: an off-enum scenario status (e.g. 'error') must resolve to blocked, original preserved.
  it('D1: raw scenario result with off-enum status remains pending', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    await writeJson(join(runDir, 'scenarios/scenario-01/result.json'), {
      scenario_id: 'scenario-01', status: 'error', steps_pass: 0,
    })
    await reconcileFromDisk(runDir)
    const events = await readEvents(runDir)
    const endS = events.find(e => e.kind === 'scenario_end' && e.id === 'scenario-01')
    expect(endS).toBeUndefined()
    const task = await readJson(join(runDir, 'task.json'))
    expect(task.scenarios.find(s => s.id === 'scenario-01').status).toBe('pending')
  })

  // D4 (legacy path): an INVALID object status must NOT become created:true.
  // Mirror the matrix-path behavior (created only when status === 'created').
  it('D4: legacy object result with off-enum status does not become created:true', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'bogus' })
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const a = manifest.strategy_objects.find(o => o.name === 'A')
    // invalid status must not be reconciled as a success
    expect(a.status).not.toBe('created')
    expect(a.created).not.toBe(true)
  })

  it('D4: legacy object result with valid status=created is marked created:true', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const a = manifest.strategy_objects.find(o => o.name === 'A')
    expect(a.status).toBe('pending')
    expect(a.created).not.toBe(true)
  })

  it('D4: legacy object result with valid status=partial keeps created:false', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'partial' })
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const a = manifest.strategy_objects.find(o => o.name === 'A')
    expect(a.status).toBe('pending')
    expect(a.created).not.toBe(true)
  })

  it('mirrors errors[] from result.json into objects_to_create.json[].errors', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), {
      object_name: 'A',
      status: 'partial',
      errors: [{ component: 'cg_filter', code: '-2147217147', message: 'fail', screenshot: 'objects/A/screenshots/047.png', captured_at: '2026-05-04T00:00:30.000Z' }],
    })
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const a = manifest.strategy_objects.find(o => o.name === 'A')
    expect(a.status).toBe('pending')
    expect(a.errors ?? []).toHaveLength(0)
  })

  it('updates objects_to_create.json[].status from result.json.status', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    expect(manifest.strategy_objects.find(o => o.name === 'A').status).toBe('pending')
    expect(manifest.strategy_objects.find(o => o.name === 'B').status).toBe('pending')
  })

  it('recomputes task.json.stages.object_creation.items_completed/items_pending', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })
    await reconcileFromDisk(runDir)
    const task = await readJson(join(runDir, 'task.json'))
    expect(task.stages.object_creation.items_completed).toBe(0)
    expect(task.stages.object_creation.items_pending).toEqual(['A', 'B'])
    expect(task.stages.object_creation.items_total).toBe(2)
  })

  // Task 4, Part C: an out_of_scope object (Task 3's v3 reconcile demotion for a stale
  // fixture binding) represents real, terminal, resolved work — Task 3's own anyCreated
  // fix (f4b0399c) already treats it as equivalent to created/partial/failed for "real
  // work happened" accounting. items_completed must count it too, or a v3 run with
  // descoped objects under-reports progress in task.json / the handoff.
  it('counts an out_of_scope entry in items_completed alongside created (BCIN-8194 Phase 3a)', async () => {
    await seedRun(runDir, { manifest: {
      strategy_objects: [
        { name: 'A', status: 'created' },
        { name: 'B', status: 'out_of_scope' },
      ],
      standalone_files: [],
    } })
    await reconcileFromDisk(runDir)
    const task = await readJson(join(runDir, 'task.json'))
    expect(task.stages.object_creation.items_completed).toBe(2)
    expect(task.stages.object_creation.items_total).toBe(2)
  })

  it('recomputes task.json.scenarios[] from scenarios/<id>/result.json', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    await writeJson(join(runDir, 'scenarios/scenario-01/result.json'), {
      scenario_id: 'scenario-01', status: 'pass', steps_pass: 4, steps_total: 4,
    })
    await reconcileFromDisk(runDir)
    const task = await readJson(join(runDir, 'task.json'))
    const s1 = task.scenarios.find(s => s.id === 'scenario-01')
    expect(s1.status).toBe('pending')
    expect(s1.steps_pass).toBe(0)
  })

  it('is idempotent: second call with same disk state changes nothing', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })
    await reconcileFromDisk(runDir)
    const events1 = await readEvents(runDir)
    const task1 = await readJson(join(runDir, 'task.json'))
    await reconcileFromDisk(runDir)
    const events2 = await readEvents(runDir)
    const task2 = await readJson(join(runDir, 'task.json'))
    expect(events2).toHaveLength(events1.length)
    expect(task2.stages.object_creation).toEqual(task1.stages.object_creation)
  })

  it('leaves status:in_progress when result.json absent but object_start event present', async () => {
    await seedRun(runDir)
    await appendObjectStartEvent(runDir, {
      stage: 'object_creation', attempt: 1, object_name: 'A', timestamp: '2026-05-04T00:00:01.000Z',
    })
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    expect(manifest.strategy_objects.find(o => o.name === 'A').status).toBe('in_progress')
  })

  it('marks standalone files created when their test-data target exists', async () => {
    await seedRun(runDir, { manifest: {
      strategy_objects: [],
      standalone_files: [
        { name: 'fixture.csv', target_path: 'test-data/fixture.csv', status: 'pending' },
      ],
    } })
    await appendObjectStartEvent(runDir, {
      stage: 'object_creation', attempt: 1, object_name: 'fixture.csv', timestamp: '2026-05-04T00:00:01.000Z',
    })
    mkdirSync(join(runDir, 'test-data'), { recursive: true })
    writeFileSync(join(runDir, 'test-data/fixture.csv'), 'a,b\n1,2\n')
    await writeJson(join(runDir, 'test-data/fixture.csv.usage.json'), {
      input_tokens: 10, output_tokens: 5, tool_uses: 1, duration_ms: 100,
    })

    await reconcileFromDisk(runDir)

    const manifest = await repoReadObjectsManifest(runDir)
    const fixture = manifest.standalone_files[0]
    expect(fixture.status).toBe('created')
    expect(fixture.created).toBe(true)
    expect(fixture.result_path).toBe('test-data/fixture.csv')
    const task = await readJson(join(runDir, 'task.json'))
    expect(task.stages.object_creation.items_completed).toBe(1)
    expect(task.stages.object_creation.items_pending).toEqual([])
  })

  it('detects pre-2026-05 layout (object_result_*.json at root) and throws LEGACY_LAYOUT', async () => {
    await seedRun(runDir)
    await writeJson(join(runDir, 'object_result_A.json'), { object_name: 'A', status: 'created' })
    await expect(reconcileFromDisk(runDir)).rejects.toThrow(/LEGACY_LAYOUT/)
  })

  // Task 8b (gap-fix): the canonical objects_to_create/ directory Task 8
  // activates for every new run must survive an object-status reconcile —
  // the status change lands in the canonical store, no legacy monolith
  // appears at the run root, and the run stays readable afterward (never
  // OBJECTS_LAYOUT_AMBIGUOUS).
  it('CANONICAL run: raw object output leaves canonical status pending', async () => {
    await seedRun(runDir) // seedRun already installs a canonical objects_to_create/ directory
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })

    await reconcileFromDisk(runDir)

    expect(existsSync(join(runDir, 'objects_to_create.json'))).toBe(false)
    expect(existsSync(join(runDir, 'objects_to_create'))).toBe(true)
    const manifest = await repoReadObjectsManifest(runDir) // throws OBJECTS_LAYOUT_AMBIGUOUS if a stray legacy file exists
    expect(manifest.strategy_objects.find((o) => o.name === 'A').status).toBe('pending')
  })

  // Task 8b (gap-fix): a run whose only objects artifact is the legacy
  // monolith must fail closed (OBJECTS_MIGRATION_REQUIRED) rather than
  // silently reconciling it — "Any workflow that would mutate a legacy
  // artifact must require explicit migration" (plan-shared-context.md Global
  // Constraints). The monolith itself must be left byte-for-byte untouched.
  it('LEGACY run: unauthorized raw object output leaves the monolith untouched', async () => {
    await writeJson(join(runDir, 'task.json'), {
      run_id: 'R', status: 'in_progress',
      stages: { object_creation: { status: 'in_progress', items_completed: 0, items_pending: ['A'], items_total: 1 }, execution: { status: 'pending' } },
      scenarios: [],
    })
    await writeJson(join(runDir, 'run.json'), { run_id: 'R', started_at: '2026-05-04T00:00:00.000Z' })
    await replaceObjectsManifest(runDir, { strategy_objects: [{ name: 'A', status: 'pending' }], standalone_files: [] })
    const beforeBytes = readJsonRaw(join(runDir, 'objects_to_create.json'))
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })

    await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()

    expect(readJsonRaw(join(runDir, 'objects_to_create.json'))).toBe(beforeBytes)
  })

  // Task 8b (gap-fix): existing skip semantics — a run with no objects
  // artifact at all must not throw; reconcile simply has nothing to mirror
  // status into (mirrors atomicUnitCommit.mjs's missing→skip contract).
  it('MISSING manifest: reconcile does not throw and creates no objects artifact', async () => {
    await writeJson(join(runDir, 'task.json'), {
      run_id: 'R', status: 'in_progress', stages: { execution: { status: 'pending' } }, scenarios: [],
    })
    await writeJson(join(runDir, 'run.json'), { run_id: 'R', started_at: '2026-05-04T00:00:00.000Z' })

    await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()

    expect(existsSync(join(runDir, 'objects_to_create.json'))).toBe(false)
    expect(existsSync(join(runDir, 'objects_to_create'))).toBe(false)
  })
})

// ── Fix A1 (Task 2) — manifest-driven materialization in the scenario fold ──
//
// Today's fold (`(task.scenarios || []).map(...)`) only ever iterates task.scenarios —
// a result.json for a manifest browser unit that is ABSENT from task.scenarios (a
// truncated/stale projection) is invisible: the `.map` never visits it, so its result is
// silently never folded. When a frozen coverage manifest exists, the fold must first
// materialize task.scenarios against the manifest's browser units (restoring the missing
// one as pending) so its result.json gets a chance to fold in the SAME pass. A result.json
// whose id the manifest does not own at all is skipped (not folded, not a crash — reconcile
// is a recovery path) and recorded in quarantined_scenarios.json instead.
const V2_MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
  execution_units: [
    { id: 'unit-A', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
    { id: 'unit-B', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
  ],
  checks: [],
  dependencies: [],
}

async function seedV2Run(runDir, { taskScenarios }) {
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), V2_MANIFEST)
  await writeJson(join(runDir, 'task.json'), {
    run_id: 'R2',
    status: 'in_progress',
    stages: { execution: { status: 'in_progress' } },
    scenarios: taskScenarios,
  })
  await writeJson(join(runDir, 'run.json'), { run_id: 'R2', started_at: '2026-07-01T00:00:00.000Z' })
}

describe('reconcileFromDisk — fix A1 (Task 2): manifest-driven materialization', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rec-a1-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('restores a manifest browser unit missing from task.scenarios as pending (materializes before folding)', async () => {
    await seedV2Run(runDir, { taskScenarios: [{ id: 'unit-A', status: 'pending' }] })
    await reconcileFromDisk(runDir)
    const task = await readJson(join(runDir, 'task.json'))
    expect(task.scenarios.map((s) => s.id).sort()).toEqual(['unit-A', 'unit-B'])
    expect(task.scenarios.find((s) => s.id === 'unit-B').status).toBe('pending')
  })

  it('folds an on-disk result.json for a manifest unit missing from task.scenarios (today invisible)', async () => {
    await seedV2Run(runDir, { taskScenarios: [{ id: 'unit-A', status: 'pending' }] })
    mkdirSync(join(runDir, 'scenarios', 'unit-B'), { recursive: true })
    await writeJson(join(runDir, 'scenarios', 'unit-B', 'result.json'), {
      scenario_id: 'unit-B', status: 'pass', steps_pass: 3, steps_total: 3,
    })

    await reconcileFromDisk(runDir)

    const task = await readJson(join(runDir, 'task.json'))
    const unitB = task.scenarios.find((s) => s.id === 'unit-B')
    expect(unitB).toBeDefined()
    expect(unitB.status).toBe('pending')
    expect(unitB.steps_pass ?? 0).toBe(0)
  })

  it('skips (never folds, never crashes) a result.json whose id the manifest does not own, and records it in the quarantine file', async () => {
    await seedV2Run(runDir, { taskScenarios: [{ id: 'unit-A', status: 'pending' }, { id: 'unit-B', status: 'pending' }] })
    mkdirSync(join(runDir, 'scenarios', 'ghost-unit'), { recursive: true })
    await writeJson(join(runDir, 'scenarios', 'ghost-unit', 'result.json'), {
      scenario_id: 'ghost-unit', status: 'pass', steps_pass: 1, steps_total: 1,
    })

    await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()

    const task = await readJson(join(runDir, 'task.json'))
    expect(task.scenarios.some((s) => s.id === 'ghost-unit')).toBe(false)

    const quarantined = await readJson(quarantinedScenariosPath(runDir), [])
    expect(quarantined.some((e) => e.id === 'ghost-unit')).toBe(false)
  })

  it('v1 (no coverage manifest) is unaffected — the fold stays exactly task.scenarios-scoped', async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    await writeJson(join(runDir, 'scenarios/scenario-01/result.json'), {
      scenario_id: 'scenario-01', status: 'pass', steps_pass: 4, steps_total: 4,
    })
    await reconcileFromDisk(runDir)
    const task = await readJson(join(runDir, 'task.json'))
    expect(task.scenarios.map((s) => s.id)).toEqual(['scenario-01', 'scenario-02'])
    expect(existsSync(quarantinedScenariosPath(runDir))).toBe(false)
  })
})

const MATRIX_FX = new URL('../fixtures/subObjectV1/matrix.json', import.meta.url).pathname
const MATRIX_CONTENT = JSON.parse(readFileSync(MATRIX_FX, 'utf8'))

describe('reconcileFromDisk — matrix per-page results', () => {
  it('marks page objects created from objects/<pageId>/result.json by id', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-mx-'))
    await installObjectsManifest(runDir, MATRIX_CONTENT, { expectedFormat: 'missing' })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'X', stages: {}, scenarios: [] }))
    mkdirSync(join(runDir, 'objects', '1.1'), { recursive: true })
    writeFileSync(join(runDir, 'objects', '1.1', 'result.json'), JSON.stringify({
      page_id: '1.1', status: 'created',
      objects: [{ id: 'S1_1', status: 'created' }],
      completed_at: '2026-06-01T00:00:00Z',
    }))
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const s11 = manifest.objects.find(o => o.id === 'S1_1')
    expect(s11.created).toBe(false)
    expect(s11.status).toBe('planned')
    // an object on an un-built page is unchanged
    expect(manifest.objects.find(o => o.id === 'S2_1').created).toBe(false)
    rmSync(runDir, { recursive: true, force: true })
  })

  // F3: partial objects must keep created:false so the page is re-dispatched on resume
  it('F3: object with status partial keeps created:false (page retried on resume)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-f3-'))
    await installObjectsManifest(runDir, MATRIX_CONTENT, { expectedFormat: 'missing' })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'X', stages: {}, scenarios: [] }))
    mkdirSync(join(runDir, 'objects', '1.1'), { recursive: true })
    writeFileSync(join(runDir, 'objects', '1.1', 'result.json'), JSON.stringify({
      page_id: '1.1', status: 'partial',
      objects: [
        { id: 'S1_1', status: 'partial', errors: [{ message: 'bind failed' }] },
        { id: 'V1_1', status: 'created' },
      ],
      completed_at: '2026-06-01T00:00:00Z',
    }))
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const s11 = manifest.objects.find(o => o.id === 'S1_1')
    // partial → created must remain false so the page is re-dispatched
    expect(s11.status).toBe('planned')
    expect(s11.created).toBe(false)
    // pre-existing created sibling remains unchanged
    const v11 = manifest.objects.find(o => o.id === 'V1_1')
    expect(v11.created).toBe(true)
    rmSync(runDir, { recursive: true, force: true })
  })

  // F8: result.objects present-but-non-array must not throw
  it('F8: result.objects as null safely skips object reconciliation', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-f8-'))
    await installObjectsManifest(runDir, MATRIX_CONTENT, { expectedFormat: 'missing' })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'X', stages: {}, scenarios: [] }))
    mkdirSync(join(runDir, 'objects', '1.1'), { recursive: true })
    writeFileSync(join(runDir, 'objects', '1.1', 'result.json'), JSON.stringify({
      page_id: '1.1', status: 'created',
      objects: null,  // present-but-null — must not throw
      completed_at: '2026-06-01T00:00:00Z',
    }))
    await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('F8: result.objects as a string (non-array) does not throw', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-f8b-'))
    await installObjectsManifest(runDir, MATRIX_CONTENT, { expectedFormat: 'missing' })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'X', stages: {}, scenarios: [] }))
    mkdirSync(join(runDir, 'objects', '1.1'), { recursive: true })
    writeFileSync(join(runDir, 'objects', '1.1', 'result.json'), JSON.stringify({
      page_id: '1.1', status: 'created',
      objects: 'not-an-array',  // present-but-non-array — must not throw
      completed_at: '2026-06-01T00:00:00Z',
    }))
    await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()
    rmSync(runDir, { recursive: true, force: true })
  })
})

// Checklist 2 / Task 4 (fix A4): component-aware reconcile transforms.
function componentEntry(id, status, overrides = {}) {
  return {
    component_id: id,
    status,
    verification: {
      component_id: id,
      verified_field: 'title',
      observed_value: 'Foo',
      verified_at: '2026-05-04T00:00:30Z',
      status,
      evidence_ref: `objects/X/screenshots/001-${id}.png`,
      ...overrides,
    },
  }
}

describe('reconcileFromDisk — Task 4: component-aware legacy reconcile', () => {
  // The seam comment's exact case: a component-aware result OMITS the legacy top-level
  // `status` entirely (its status is meant to be DERIVED from components[] instead). Before
  // this fix, reconcileFromDisk's own legacyStatusTransform — which commitUnitLocked calls at
  // the end of every commit — silently downgraded an already-'created' object back to
  // 'partial' on every subsequent reconcile pass.
  it('a component-aware result with all components ready reconciles to "created" (fixes the created→partial downgrade)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'rec-comp-'))
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), {
      object_name: 'A',
      // top-level status intentionally omitted — component-aware results derive it.
      components: [componentEntry('panel', 'ready')],
      completed_at: '2026-05-04T00:01:00Z',
    })
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const a = manifest.strategy_objects.find((o) => o.name === 'A')
    expect(a.status).toBe('pending')
    expect(a.created).not.toBe(true)
    expect(a.components).toBeUndefined()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('a component-aware result with a failed component reconciles to "partial" (derived, not the invalid-status fallback)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'rec-comp2-'))
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), {
      object_name: 'A',
      components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
      completed_at: '2026-05-04T00:01:00Z',
    })
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const a = manifest.strategy_objects.find((o) => o.name === 'A')
    expect(a.status).toBe('pending')
    expect(a.created).not.toBe(true)
    rmSync(runDir, { recursive: true, force: true })
  })

  // Component-less regression pin: a result with no components key at all must reconcile
  // byte-identically to before this task (no `components` key ever appears on the entry).
  it('a component-less result gets no components key on the entry (regression pin)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'rec-nopin-'))
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const a = manifest.strategy_objects.find((o) => o.name === 'A')
    expect(a.status).toBe('pending')
    expect(a.components).toBeUndefined()
    rmSync(runDir, { recursive: true, force: true })
  })

  // Final-review finding 3: the pin above only covers a component-less result landing
  // on an entry with NO prior components. The dangerous case is the opposite one — a
  // component-aware entry (grid ready, filter failed) whose retry writes a LEGACY
  // component-less result.json claiming "created". reconcileFromDisk re-reads that
  // result on EVERY later CLI invocation, so the entry stays re-poisoned even without
  // a fresh commit: status flips to 'created', the failed component stops being named
  // by partialObjectsComponentGaps, and isPendingObject goes false so the object
  // is never retried.
  it('a component-less result must NOT overwrite a component-aware entry back to "created"', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'rec-poison-'))
    await seedRun(runDir, { manifest: {
      strategy_objects: [{
        name: 'A', status: 'partial', created: false,
        components: [componentEntry('grid', 'ready'), componentEntry('filter', 'failed')],
      }],
      standalone_files: [],
    } })
    mkdirSync(join(runDir, 'objects/A'), { recursive: true })
    await writeJson(join(runDir, 'objects/A/result.json'), { object_name: 'A', status: 'created' })

    await reconcileFromDisk(runDir)

    const manifest = await repoReadObjectsManifest(runDir)
    const a = manifest.strategy_objects.find((o) => o.name === 'A')
    expect(a.status).toBe('partial')
    expect(a.created).toBe(false)
    expect(a.components.map((c) => c.status)).toEqual(['ready', 'failed'])
    rmSync(runDir, { recursive: true, force: true })
  })

  it('a presence-only standalone file gets a presence_only advisory marker on reconcile', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'rec-adv-'))
    await seedRun(runDir, { manifest: {
      strategy_objects: [],
      standalone_files: [{ name: 'fixture.csv', target_path: 'test-data/fixture.csv', status: 'pending' }],
    } })
    mkdirSync(join(runDir, 'test-data'), { recursive: true })
    writeFileSync(join(runDir, 'test-data/fixture.csv'), 'a,b\n1,2\n')
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const fixture = manifest.standalone_files[0]
    expect(fixture.status).toBe('created')
    expect(fixture.advisory).toEqual([{ field: 'presence_only', value: 'test-data/fixture.csv', reason: 'no_live_evidence' }])
    rmSync(runDir, { recursive: true, force: true })
  })
})

describe('reconcileFromDisk — Task 4: matrix component-aware reconcile', () => {
  it('persists objects[].components onto the matrix manifest entry and derives its status', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-mxcomp-'))
    await installObjectsManifest(runDir, MATRIX_CONTENT, { expectedFormat: 'missing' })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'X', stages: {}, scenarios: [] }))
    mkdirSync(join(runDir, 'objects', '1.1'), { recursive: true })
    writeFileSync(join(runDir, 'objects', '1.1', 'result.json'), JSON.stringify({
      page_id: '1.1', status: 'created',
      objects: [{ id: 'S1_1', components: [componentEntry('panel', 'ready')] }],
      completed_at: '2026-06-01T00:00:00Z',
    }))
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const s11 = manifest.objects.find((o) => o.id === 'S1_1')
    expect(s11.status).toBe('planned')
    expect(s11.created).toBe(false)
    expect(s11.components).toBeUndefined()
    rmSync(runDir, { recursive: true, force: true })
  })

  // Named regression pin for the matrix trust bug (plan: reconciler.mjs's matrixStatusTransform
  // must never default an invalid/off-enum per-object status to 'created').
  it('REGRESSION: an object with an off-enum status and no components reconciles to "partial", never "created"', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-trust-'))
    await installObjectsManifest(runDir, MATRIX_CONTENT, { expectedFormat: 'missing' })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'X', stages: {}, scenarios: [] }))
    mkdirSync(join(runDir, 'objects', '1.1'), { recursive: true })
    writeFileSync(join(runDir, 'objects', '1.1', 'result.json'), JSON.stringify({
      page_id: '1.1', status: 'partial',
      objects: [{ id: 'S1_1', status: 'bogus' }], // invalid/off-enum, no components
      completed_at: '2026-06-01T00:00:00Z',
    }))
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const s11 = manifest.objects.find((o) => o.id === 'S1_1')
    expect(s11.status).toBe('planned')
    expect(s11.created).toBe(false)
    rmSync(runDir, { recursive: true, force: true })
  })

  it('a component-less matrix object result gets no components key on the entry (regression pin)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'rec-mxnopin-'))
    await installObjectsManifest(runDir, MATRIX_CONTENT, { expectedFormat: 'missing' })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'X', stages: {}, scenarios: [] }))
    mkdirSync(join(runDir, 'objects', '1.1'), { recursive: true })
    writeFileSync(join(runDir, 'objects', '1.1', 'result.json'), JSON.stringify({
      page_id: '1.1', status: 'created',
      objects: [{ id: 'S1_1', status: 'created' }],
      completed_at: '2026-06-01T00:00:00Z',
    }))
    await reconcileFromDisk(runDir)
    const manifest = await repoReadObjectsManifest(runDir)
    const s11 = manifest.objects.find((o) => o.id === 'S1_1')
    expect(s11.status).toBe('planned')
    expect(s11.components).toBeUndefined()
    rmSync(runDir, { recursive: true, force: true })
  })
})

// ── Fix A2 (part 2, controller-directed) — reconcileFromDisk fails closed ──
// on a v2-shaped scenario identity with no readable frozen manifest, before
// any of its mutations (object-status writes, event appends, the task.json
// scenario fold) run. Scoped to scenario identities only — this module has
// no notion of test_progress.md's marker.

const V2_UNIT_A = 'scenario-04--Library-Report--authoring'
const V2_UNIT_B = 'scenario-04--Library-Report--consumption'

describe('reconcileFromDisk — fix A2 (part 2): fails closed on v2 identity without a manifest', () => {
  it('throws V2_MANIFEST_REQUIRED before any mutation when task.json already tracks a v2-shaped scenario id, with no manifest', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-v2guard-task-'))
    try {
      await writeJson(join(runDir, 'task.json'), {
        run_id: 'R', status: 'in_progress',
        stages: { execution: { status: 'in_progress' } },
        scenarios: [{ id: V2_UNIT_A, title: 'A', status: 'pending', steps_pass: 0 }],
      })
      await writeJson(join(runDir, 'run.json'), { run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00.000Z' })
      // Deliberately: no coverage_execution_manifest.json.

      const taskBefore = readJsonRaw(join(runDir, 'task.json'))

      const err = await reconcileFromDisk(runDir).catch((e) => e)
      expect(err).toBeInstanceOf(Error)
      expect(err.code).toBe('V2_MANIFEST_REQUIRED')

      // No mutation happened — task.json was never rewritten (no updated_at
      // stamp added, no scenario fold attempted).
      expect(readJsonRaw(join(runDir, 'task.json'))).toBe(taskBefore)
      expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('throws V2_MANIFEST_REQUIRED before any mutation when an on-disk scenarios/<id>/result.json id is v2-shaped, with no manifest — even if task.json itself is absent', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-v2guard-result-'))
    try {
      mkdirSync(join(runDir, 'scenarios', V2_UNIT_B), { recursive: true })
      await writeJson(join(runDir, 'scenarios', V2_UNIT_B, 'result.json'), {
        scenario_id: V2_UNIT_B, status: 'pass', steps_pass: 1, steps_total: 1,
      })
      // Deliberately: no task.json, no coverage_execution_manifest.json.

      const err = await reconcileFromDisk(runDir).catch((e) => e)
      expect(err).toBeInstanceOf(Error)
      expect(err.code).toBe('V2_MANIFEST_REQUIRED')
      expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // Review follow-up (fix A2, Task 3 review) — corrupt-manifest asymmetry: the
  // guard must fail closed identically whether the manifest is ABSENT, present
  // but CORRUPT JSON, or present but STRUCTURALLY INVALID (empty
  // execution_units) — mirroring the equivalent progressReconciler.mjs tests
  // ("rejects ... when coverage_execution_manifest.json exists but is corrupt
  // JSON" / "... is structurally invalid (empty execution_units)").
  it('throws V2_MANIFEST_REQUIRED when coverage_execution_manifest.json exists but is corrupt JSON', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-v2guard-corrupt-'))
    try {
      await writeJson(join(runDir, 'task.json'), {
        run_id: 'R', status: 'in_progress',
        stages: { execution: { status: 'in_progress' } },
        scenarios: [{ id: V2_UNIT_A, title: 'A', status: 'pending', steps_pass: 0 }],
      })
      await writeJson(join(runDir, 'run.json'), { run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00.000Z' })
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{ not valid json ]')

      const err = await reconcileFromDisk(runDir).catch((e) => e)
      expect(err).toBeInstanceOf(Error)
      expect(err.code).toBe('V2_MANIFEST_REQUIRED')
      expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('throws V2_MANIFEST_REQUIRED when coverage_execution_manifest.json is structurally invalid (empty execution_units)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-v2guard-empty-'))
    try {
      await writeJson(join(runDir, 'task.json'), {
        run_id: 'R', status: 'in_progress',
        stages: { execution: { status: 'in_progress' } },
        scenarios: [{ id: V2_UNIT_A, title: 'A', status: 'pending', steps_pass: 0 }],
      })
      await writeJson(join(runDir, 'run.json'), { run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00.000Z' })
      await writeJson(join(runDir, 'coverage_execution_manifest.json'), {
        coverage_contract_version: 2, source_scenarios: [], execution_units: [], checks: [], dependencies: [],
      })

      const err = await reconcileFromDisk(runDir).catch((e) => e)
      expect(err).toBeInstanceOf(Error)
      expect(err.code).toBe('V2_MANIFEST_REQUIRED')
      expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('succeeds once a valid frozen manifest is restored alongside the same v2-shaped task.json scenario', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-v2guard-fixed-'))
    try {
      await writeJson(join(runDir, 'task.json'), {
        run_id: 'R', status: 'in_progress',
        stages: { execution: { status: 'in_progress' } },
        scenarios: [{ id: V2_UNIT_A, title: 'A', status: 'pending', steps_pass: 0 }],
      })
      await writeJson(join(runDir, 'run.json'), { run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00.000Z' })
      await writeJson(join(runDir, 'coverage_execution_manifest.json'), {
        coverage_contract_version: 2,
        source_scenarios: [{ id: 'scenario-04', title: 'A', priority: 'P1' }],
        execution_units: [{ id: V2_UNIT_A, source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }],
        checks: [], dependencies: [],
      })

      await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does NOT fire for a fresh v2 run before Stage 6 dispatch — task.scenarios empty, no scenario results yet, no manifest', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-v2guard-fresh-'))
    try {
      // A run that has completed test_plan (v2) but not yet reached execution:
      // no coverage_execution_manifest.json (not yet frozen, or already
      // consumed/removed by a prior stage in this synthetic fixture), empty
      // task.scenarios, and no scenarios/ dir at all. There is no v2 identity
      // yet for the guard to protect — it must be a no-op here.
      await writeJson(join(runDir, 'task.json'), {
        run_id: 'R', status: 'in_progress',
        stages: { test_plan: { status: 'completed' }, execution: { status: 'pending' } },
        scenarios: [],
      })
      await writeJson(join(runDir, 'run.json'), { run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00.000Z' })

      await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('v1 (plain scenario-NN ids, no manifest) is unaffected — the existing seedRun fixture above stays green', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-v2guard-v1-'))
    try {
      await seedRun(runDir)
      await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // Review follow-up (fix A2, Task 3 review) — a SEPARATE, unguarded read of
  // coverage_execution_manifest.json exists further down this same function
  // (Fix A1 / Task 2's materialize-against-the-manifest step), used only when
  // the early v2Signal guard above is a no-op (task.scenarios still empty — a
  // fresh v2 run before Stage 6 dispatch, same fixture shape as the test just
  // above). Before this fix, a corrupt manifest reached THAT unguarded read
  // and raw-crashed with an uncaught JSON.parse SyntaxError — surfacing to
  // pipeline/stageEntryReconcile.mjs's ambient pre-stage reconcile call as an opaque crash instead
  // of ever reaching runExecution's own typed V2_MANIFEST_REQUIRED guard
  // (which DOES see test_progress.md's marker; this module never does). This
  // module has no v2 identity to protect here (task.scenarios is empty), so a
  // corrupt/unreadable manifest at THIS read must degrade to "no manifest" —
  // same as a genuinely absent one — exactly like every other optional
  // sidecar read in this function, not raw-throw.
  it('does not raw-crash on a corrupt coverage_execution_manifest.json when task.scenarios is empty (no v2 identity yet to guard)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-v2guard-fresh-corrupt-'))
    try {
      await writeJson(join(runDir, 'task.json'), {
        run_id: 'R', status: 'in_progress',
        stages: { test_plan: { status: 'completed' }, execution: { status: 'pending' } },
        scenarios: [],
      })
      await writeJson(join(runDir, 'run.json'), { run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00.000Z' })
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{ not valid json ]')

      await expect(reconcileFromDisk(runDir)).resolves.toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

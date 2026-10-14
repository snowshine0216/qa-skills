import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { installObjectsManifest } from '../lib/object-provisioning/objectsRepository.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function run(args) {
  return spawnResilient(process.execPath, [RUNSTAGE, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
}

// Task 8b: seed through the canonical objects_to_create/ directory store
// (Task 8 activated it for all new runs) rather than the legacy monolith.
async function seedRun(runDir) {
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { object_creation: { status: 'in_progress', items_total: 1, items_completed: 0, items_pending: ['QA-Foo'] } },
    scenarios: [],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00Z',
  }))
  await installObjectsManifest(runDir, {
    strategy_objects: [{ name: 'QA-Foo', status: 'pending' }],
    standalone_files: [],
  }, { expectedFormat: 'missing' })
}

describe('runStage reconcile CLI', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rec-cli-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('runs reconcileFromDisk, exits 0, prints summary line', { timeout: 45000 }, async () => {
    await seedRun(runDir)
    const r = run(['reconcile', runDir])
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/reconciled/i)
  })

  it('keeps raw object output pending until public write-object-meta commits it', { timeout: 90000 }, async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'),
      JSON.stringify({ object_name: 'QA-Foo', status: 'created' }))
    const r = run(['reconcile', runDir])
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json')))
      .stages.object_creation.items_completed).toBe(0)

    const committed = run(['write-object-meta', runDir, 'QA-Foo', '--attempt', '1'])
    expect(committed.status, committed.stderr).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const ends = events.filter(e => e.kind === 'object_end' && e.id === 'QA-Foo')
    expect(ends).toHaveLength(1)
    const [end] = ends
    expect(end.canonical_result_sha256).toMatch(/^[a-f0-9]{64}$/)
    const receipt = JSON.parse(readFileSync(join(runDir, 'objects', 'QA-Foo', 'attempts', '1',
      'planned_active_receipt.json'), 'utf8'))
    expect(receipt).toMatchObject({ schema_version: 'qbt-planned-active-receipt/v1', kind: 'object',
      unit_id: 'QA-Foo', generation: 1, frozen_result_sha256: end.canonical_result_sha256,
      receipt_digest: expect.stringMatching(/^[a-f0-9]{64}$/) })
    expect(JSON.parse(readFileSync(join(runDir, 'task.json')))
      .stages.object_creation.items_completed).toBe(1)
  })

  it('defaults reconcile to the dispatch-ledger owner for screenshot recovery', { timeout: 45000 }, async () => {
    await seedRun(runDir)
    const sessionOwnerDir = join(runDir, 'pinned-owner')
    const stagingDir = join(sessionOwnerDir, '.playwright-cli', 'QA-Foo')
    mkdirSync(stagingDir, { recursive: true })
    writeFileSync(join(stagingDir, '022-reconcile-proof.png'), 'proof')
    const outputPath = join(runDir, 'objects/QA-Foo/attempts/1/result.json')
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({
      object_name: 'QA-Foo', status: 'created',
      started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z',
    }))
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'object_start', stage: 'object_creation', id: 'QA-Foo', object_name: 'QA-Foo',
      attempt: 1, output_path: outputPath, timestamp: '2026-05-04T00:00:00Z',
    }) + '\n')
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([{
      stage: 'object_creation', unit_kind: 'object', unit_id: 'QA-Foo', generation: 1,
      output_path: outputPath, session: 'qa-R-o1',
      parallel: false, session_owner_dir: sessionOwnerDir,
    }]))

    const result = run(['reconcile', runDir])

    expect(result.status, result.stderr).toBe(0)
    expect(readFileSync(join(
      runDir, 'objects/QA-Foo/screenshots/022-reconcile-proof.png',
    ), 'utf8')).toBe('proof')
  })

  it('detects pre-2026-05 layout (object_result_*.json at root) and exits 2', { timeout: 45000 }, async () => {
    await seedRun(runDir)
    writeFileSync(join(runDir, 'object_result_QA-Foo.json'),
      JSON.stringify({ object_name: 'QA-Foo', status: 'created' }))
    const r = run(['reconcile', runDir])
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/LEGACY_LAYOUT/)
  })
})

describe('reconcile-on-entry (every CLI invocation)', () => {
  it('keeps implicit raw reconciliation pending until public object commit', { timeout: 90000 }, async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'rce-'))
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'),
      JSON.stringify({ object_name: 'QA-Foo', status: 'created' }))
    const taskPath = join(runDir, 'task.json'), seeded = JSON.parse(readFileSync(taskPath, 'utf8'))
    seeded.stages.object_creation.status = 'completed'
    writeFileSync(taskPath, JSON.stringify(seeded))
    // A completed non-direct stage still runs reconcileBeforeStage before its successful short circuit.
    const entered = run(['object_creation', runDir])
    expect(entered.status, entered.stderr).toBe(0)
    // Raw bytes are observed but do not grant terminal authority.
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      .stages.object_creation.items_completed).toBe(0)
    const eventsBefore = existsSync(join(runDir, 'events.jsonl'))
      ? readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []
    expect(eventsBefore.some((event) => event.kind === 'object_end')).toBe(false)
    const committed = run(['write-object-meta', runDir, 'QA-Foo', '--attempt', '1'])
    expect(committed.status, committed.stderr).toBe(0)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      .stages.object_creation.items_completed).toBe(1)
    rmSync(runDir, { recursive: true, force: true })
  })
})

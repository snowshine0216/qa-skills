import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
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

  it('synthesizes missing object_end events from disk', { timeout: 45000 }, async () => {
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'),
      JSON.stringify({ object_name: 'QA-Foo', status: 'created' }))
    const r = run(['reconcile', runDir])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const end = events.find(e => e.kind === 'object_end' && e.id === 'QA-Foo')
    expect(end).toBeDefined()
    expect(end.reconciled).toBe(true)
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
  it('runs reconcileFromDisk implicitly before stage handlers when objects/<name>/result.json is on disk', { timeout: 45000 }, async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'rce-'))
    await seedRun(runDir)
    mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Foo/result.json'),
      JSON.stringify({ object_name: 'QA-Foo', status: 'created' }))
    // Simulate calling a noop stage that should reconcile first.
    const r = run(['object_creation', runDir])
    // Should not blow up — and after the call task.json should reflect the disk state.
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.object_creation.items_completed).toBe(1)
    rmSync(runDir, { recursive: true, force: true })
  })
})

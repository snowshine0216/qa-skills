import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { installObjectsManifest } from '../lib/object-provisioning/objectsRepository.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function run(args) {
  return spawnResilient(process.execPath, [RUNSTAGE, ...args], { encoding: 'utf8', timeout: 10000 })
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

  it('runs reconcileFromDisk, exits 0, prints summary line', async () => {
    await seedRun(runDir)
    const r = run(['reconcile', runDir])
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/reconciled/i)
  })

  it('synthesizes missing object_end events from disk', async () => {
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

  it('detects pre-2026-05 layout (object_result_*.json at root) and exits 2', async () => {
    await seedRun(runDir)
    writeFileSync(join(runDir, 'object_result_QA-Foo.json'),
      JSON.stringify({ object_name: 'QA-Foo', status: 'created' }))
    const r = run(['reconcile', runDir])
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/LEGACY_LAYOUT/)
  })
})

describe('reconcile-on-entry (every CLI invocation)', () => {
  it('runs reconcileFromDisk implicitly before stage handlers when objects/<name>/result.json is on disk', async () => {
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

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { installObjectsManifest, readObjectsManifest as repoReadObjectsManifest } from '../lib/object-provisioning/objectsRepository.mjs'

// Budgets below are RUNTIME-MEASURED, not read off the source: an instrumented
// full-suite run recorded the spawns each test actually makes, which is the only
// way to count children reached through a helper or inside a loop. Each is
// sum(spawns x MAX_ATTEMPTS x that spawn's timeout) + SETUP_HEADROOM_MS — the rule
// test-support/spawnResilient.mjs states and lib/spawnTimeoutBudget.mjs enforces,
// now including spawns reached through a helper and repeated by a loop.
//
// 4 spawn(s) x MAX_ATTEMPTS x their timeout + SETUP_HEADROOM_MS
const FOUR_SPAWN_BUDGET_MS = 165000

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function simulateObjectSubagent(runDir, name, { status = 'created', errors = [], makeStrayPng = false } = {}) {
  const dir = join(runDir, 'objects', name)
  mkdirSync(join(dir, 'screenshots'), { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify({
    object_name: name, status, errors, started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z',
  }))
  if (makeStrayPng) writeFileSync(join(runDir, `screenshot-stray-${name}.png`), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
}

function writeObjectManifest(runDir, name) {
  const path = join(runDir, `spawn_manifest_objects_${name}.json`)
  writeFileSync(path, JSON.stringify({
    requests: [{
      generation: 1,
      openclaw: {
        agentName: 'qa-object-creator',
        args: { label: `create-object-1-${name}`, task: 'x'.repeat(40), output_file: join(runDir, 'objects', name, 'result.json') },
        env: { QA_BROWSER_UNIT_ID: name },
      },
    }],
  }))
  return path
}

function makeFakeStrategyTestCli(dir) {
  const binDir = join(dir, 'bin')
  mkdirSync(binDir, { recursive: true })
  const cli = join(binDir, 'strategy-test-run')
  writeFileSync(cli, `#!/bin/sh\necho '{"ok":true,"applied_files":[],"already_promoted":[]}'\nexit 0\n`)
  chmodSync(cli, 0o755)
  return dir  // repoRoot = dir so that resolve(dir, 'bin', 'strategy-test-run') finds the fake
}

// Task 8b: seed through the canonical objects_to_create/ directory store
// (Task 8 activated it for all new runs) rather than the legacy monolith.
async function seed(runDir) {
  mkdirSync(join(runDir, 'st'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { object_creation: { status: 'in_progress' } },
    scenarios: [],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: join(runDir, 'st'), started_at: '2026-05-04T00:00:00Z',
  }))
  await installObjectsManifest(runDir, {
    strategy_objects: [
      { name: 'QA-Foo', status: 'pending' },
      { name: 'QA-Bar', status: 'pending' },
    ],
    standalone_files: [],
  }, { expectedFormat: 'missing' })
}

function runCli(args, env) {
  return spawnResilient(process.execPath, [RUNSTAGE, ...args], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, RUN_ID: 'R', ...env },
  })
}

describe('runStage end-to-end (per-unit rework)', () => {
  let runDir, repoRoot
  beforeEach(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'e2e-'))
    await seed(runDir)
    repoRoot = makeFakeStrategyTestCli(runDir)
  })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function dispatchAndCommitObject(name, result = {}) {
    const manifestPath = writeObjectManifest(runDir, name)
    runCli(['mark-object-dispatched', runDir, name, '--subagent', 'qa-object-creator', '--manifest-path', manifestPath, '--attempt', '1'], { QA_STRATEGY_TEST_REPO_ROOT: repoRoot })
    simulateObjectSubagent(runDir, name, result)
    runCli(['write-object-meta', runDir, name, '--agent-name', 'qa-object-creator', '--agent-runtime', 'claude'], { QA_STRATEGY_TEST_REPO_ROOT: repoRoot })
  }

  it('Stage 5 with fake subagents leaves no PNGs at run-dir root', { timeout: FOUR_SPAWN_BUDGET_MS }, () => {
    dispatchAndCommitObject('QA-Foo', { makeStrayPng: true })
    dispatchAndCommitObject('QA-Bar', { makeStrayPng: true })
    const rootPngs = readdirSync(runDir).filter(f => f.endsWith('.png'))
    expect(rootPngs).toHaveLength(0)
  })

  it('all units report status: created after the commit', { timeout: FOUR_SPAWN_BUDGET_MS }, async () => {
    dispatchAndCommitObject('QA-Foo')
    dispatchAndCommitObject('QA-Bar')
    const manifest = await repoReadObjectsManifest(runDir)
    expect(manifest.strategy_objects.map(o => o.status)).toEqual(['created', 'created'])
  })

  it('events.jsonl has matched object_start/object_end pairs for every unit', { timeout: FOUR_SPAWN_BUDGET_MS }, () => {
    dispatchAndCommitObject('QA-Foo')
    dispatchAndCommitObject('QA-Bar')
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    for (const name of ['QA-Foo', 'QA-Bar']) {
      expect(events.find(e => e.kind === 'object_start' && e.id === name)).toBeDefined()
      expect(events.find(e => e.kind === 'object_end' && e.id === name)).toBeDefined()
    }
  })

  it('run_usage.json.totals are non-zero', { timeout: FOUR_SPAWN_BUDGET_MS }, () => {
    dispatchAndCommitObject('QA-Foo')
    dispatchAndCommitObject('QA-Bar')
    const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
    expect(usage.totals.total_tokens).toBeGreaterThan(0)
    expect(usage.coverage_status).toBe('complete')
    expect(usage.canonical).toBeUndefined()
  })

  it('objects_to_create.json mirrors errors[] for the partial subagent', { timeout: FOUR_SPAWN_BUDGET_MS }, async () => {
    dispatchAndCommitObject('QA-Foo', {
      status: 'partial',
      errors: [{ component: 'cg_filter', code: '-2147217147', message: 'boom', screenshot: 'objects/QA-Foo/screenshots/047.png', captured_at: '2026-05-04T00:00:30Z' }],
    })
    dispatchAndCommitObject('QA-Bar')
    const manifest = await repoReadObjectsManifest(runDir)
    const foo = manifest.strategy_objects.find(o => o.name === 'QA-Foo')
    expect(foo.status).toBe('partial')
    expect(foo.errors).toHaveLength(1)
    expect(foo.errors[0].screenshot).toBe('objects/QA-Foo/screenshots/047.png')
  })
})

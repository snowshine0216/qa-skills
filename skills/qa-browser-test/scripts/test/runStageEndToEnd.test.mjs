import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function simulateObjectSubagent(runDir, name, { status = 'created', errors = [], makeStrayPng = false } = {}) {
  const dir = join(runDir, 'objects', name)
  mkdirSync(join(dir, 'screenshots'), { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify({
    object_name: name, status, errors, started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z',
  }))
  writeFileSync(join(runDir, `spawn_manifest_objects_${name}.json`), JSON.stringify({
    requests: [{
      openclaw: {
        agentName: 'qa-object-creator',
        args: { label: `create-object-1-${name}`, task: 'x'.repeat(40), output_file: join(dir, 'result.json') },
        env: { QA_BROWSER_UNIT_ID: name },
      },
    }],
  }))
  if (makeStrayPng) writeFileSync(join(runDir, `screenshot-stray-${name}.png`), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
}

function makeFakeStrategyTestCli(dir) {
  const binDir = join(dir, 'bin')
  mkdirSync(binDir, { recursive: true })
  const cli = join(binDir, 'strategy-test-run')
  writeFileSync(cli, `#!/bin/sh\necho '{"ok":true,"applied_files":[],"already_promoted":[]}'\nexit 0\n`)
  chmodSync(cli, 0o755)
  return dir  // repoRoot = dir so that resolve(dir, 'bin', 'strategy-test-run') finds the fake
}

function seed(runDir) {
  mkdirSync(join(runDir, 'st'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { object_creation: { status: 'in_progress' } },
    scenarios: [],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: join(runDir, 'st'), started_at: '2026-05-04T00:00:00Z',
  }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    strategy_objects: [
      { name: 'QA-Foo', status: 'pending' },
      { name: 'QA-Bar', status: 'pending' },
    ],
    standalone_files: [],
  }))
}

function runCli(args, env) {
  return spawnSync(process.execPath, [RUNSTAGE, ...args], {
    encoding: 'utf8', timeout: 15000,
    env: { ...process.env, RUN_ID: 'R', ...env },
  })
}

describe('runStage end-to-end (per-unit rework)', () => {
  let runDir, repoRoot
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'e2e-'))
    seed(runDir)
    repoRoot = makeFakeStrategyTestCli(runDir)
  })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function commitObject(name) {
    runCli(['mark-object-dispatched', runDir, name, '--subagent', 'qa-object-creator', '--manifest-path', '/m'], { QA_STRATEGY_TEST_REPO_ROOT: repoRoot })
    runCli(['write-object-meta', runDir, name, '--agent-name', 'qa-object-creator', '--agent-runtime', 'claude'], { QA_STRATEGY_TEST_REPO_ROOT: repoRoot })
  }

  it('Stage 5 with fake subagents leaves no PNGs at run-dir root', () => {
    simulateObjectSubagent(runDir, 'QA-Foo', { makeStrayPng: true })
    simulateObjectSubagent(runDir, 'QA-Bar', { makeStrayPng: true })
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const rootPngs = readdirSync(runDir).filter(f => f.endsWith('.png'))
    expect(rootPngs).toHaveLength(0)
  })

  it('all units report status: created after the commit', () => {
    simulateObjectSubagent(runDir, 'QA-Foo')
    simulateObjectSubagent(runDir, 'QA-Bar')
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const manifest = JSON.parse(readFileSync(join(runDir, 'objects_to_create.json'), 'utf8'))
    expect(manifest.strategy_objects.map(o => o.status)).toEqual(['created', 'created'])
  })

  it('events.jsonl has matched object_start/object_end pairs for every unit', () => {
    simulateObjectSubagent(runDir, 'QA-Foo')
    simulateObjectSubagent(runDir, 'QA-Bar')
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    for (const name of ['QA-Foo', 'QA-Bar']) {
      expect(events.find(e => e.kind === 'object_start' && e.id === name)).toBeDefined()
      expect(events.find(e => e.kind === 'object_end' && e.id === name)).toBeDefined()
    }
  })

  it('run_usage.json.totals are non-zero', () => {
    simulateObjectSubagent(runDir, 'QA-Foo')
    simulateObjectSubagent(runDir, 'QA-Bar')
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
    expect(usage.totals.total_tokens).toBeGreaterThan(0)
    expect(usage.coverage_status).toBe('complete')
    expect(usage.canonical).toBeUndefined()
  })

  it('objects_to_create.json mirrors errors[] for the partial subagent', () => {
    simulateObjectSubagent(runDir, 'QA-Foo', {
      status: 'partial',
      errors: [{ component: 'cg_filter', code: '-2147217147', message: 'boom', screenshot: 'objects/QA-Foo/screenshots/047.png', captured_at: '2026-05-04T00:00:30Z' }],
    })
    simulateObjectSubagent(runDir, 'QA-Bar')
    commitObject('QA-Foo')
    commitObject('QA-Bar')
    const manifest = JSON.parse(readFileSync(join(runDir, 'objects_to_create.json'), 'utf8'))
    const foo = manifest.strategy_objects.find(o => o.name === 'QA-Foo')
    expect(foo.status).toBe('partial')
    expect(foo.errors).toHaveLength(1)
    expect(foo.errors[0].screenshot).toBe('objects/QA-Foo/screenshots/047.png')
  })
})

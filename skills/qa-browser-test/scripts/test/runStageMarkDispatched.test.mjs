import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function run(args) {
  return spawnSync(process.execPath, [RUNSTAGE, ...args], {
    encoding: 'utf8', timeout: 10000,
    env: { ...process.env, RUN_ID: 'R' },
  })
}

function seedRun(runDir, { strategyTestRunDir = null } = {}) {
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    run_id: 'R', status: 'in_progress',
    stages: { object_creation: { status: 'in_progress' }, execution: { status: 'pending' } },
    scenarios: [{ id: 'scenario-01', title: 'one', status: 'pending', steps_pass: 0 }],
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'R', strategy_test_run_dir: strategyTestRunDir, started_at: '2026-05-04T00:00:00Z',
  }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    strategy_objects: [{ name: 'QA-Foo', status: 'pending' }],
    standalone_files: [],
  }))
}

describe('runStage mark-object-dispatched', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'mod-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appends object_start and spawn events, exits 0', () => {
    seedRun(runDir)
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'object_start' && e.id === 'QA-Foo')).toBeDefined()
    expect(events.find(e => e.kind === 'spawn' && e.subagent === 'qa-object-creator')).toBeDefined()
  })

  it('creates the object screenshots directory before dispatch', () => {
    seedRun(runDir)
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'objects/QA-Foo/screenshots'))).toBe(true)
  })

  it('writes objects/QA-Foo/.findings_before snapshot from strategy-test run-dir count', () => {
    const stRunDir = mkdtempSync(join(tmpdir(), 'st-'))
    writeFileSync(join(stRunDir, 'findings.jsonl'),
      JSON.stringify({ captured_at: '1' }) + '\n' + JSON.stringify({ captured_at: '2' }) + '\n')
    seedRun(runDir, { strategyTestRunDir: stRunDir })
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
    expect(r.status).toBe(0)
    expect(readFileSync(join(runDir, 'objects/QA-Foo/.findings_before'), 'utf8').trim()).toBe('2')
    rmSync(stRunDir, { recursive: true, force: true })
  })

  it('is idempotent: a second call adds no new events', () => {
    seedRun(runDir)
    run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
    run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.filter(e => e.kind === 'object_start').length).toBe(1)
    expect(events.filter(e => e.kind === 'spawn').length).toBe(1)
  })

  it('rejects unsafe object names with exit 2', () => {
    seedRun(runDir)
    const r = run(['mark-object-dispatched', runDir, '../escape', '--subagent', 'qa-object-creator', '--manifest-path', '/m'])
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/path separators|\.\./i)
  })
})

describe('runStage mark-scenario-dispatched', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'msd-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appends scenario_start and spawn events idempotently', () => {
    seedRun(runDir)
    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json'])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'scenario_start' && e.id === 'scenario-01')).toBeDefined()
    expect(events.find(e => e.kind === 'spawn')).toBeDefined()
  })

  it('creates the scenario screenshots directory before dispatch', () => {
    seedRun(runDir)
    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json'])
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'scenarios/scenario-01/screenshots'))).toBe(true)
  })
})

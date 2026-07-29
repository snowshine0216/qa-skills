import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')

function run(args) {
  return spawnResilient(process.execPath, [RUNSTAGE, ...args], {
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
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json', '--attempt', '1'])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'object_start' && e.id === 'QA-Foo')).toBeDefined()
    expect(events.find(e => e.kind === 'spawn' && e.subagent === 'qa-object-creator')).toBeDefined()
  })

  it('creates the object screenshots directory before dispatch', () => {
    seedRun(runDir)
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json', '--attempt', '1'])
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'objects/QA-Foo/screenshots'))).toBe(true)
  })

  it('writes objects/QA-Foo/.findings_before snapshot from strategy-test run-dir count', () => {
    const stRunDir = mkdtempSync(join(tmpdir(), 'st-'))
    writeFileSync(join(stRunDir, 'findings.jsonl'),
      JSON.stringify({ captured_at: '1' }) + '\n' + JSON.stringify({ captured_at: '2' }) + '\n')
    seedRun(runDir, { strategyTestRunDir: stRunDir })
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json', '--attempt', '1'])
    expect(r.status).toBe(0)
    expect(readFileSync(join(runDir, 'objects/QA-Foo/.findings_before'), 'utf8').trim()).toBe('2')
    rmSync(stRunDir, { recursive: true, force: true })
  })

  it('is idempotent: a second call at the same attempt adds no new events', { timeout: 45000 }, () => {
    seedRun(runDir)
    run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json', '--attempt', '1'])
    run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json', '--attempt', '1'])
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.filter(e => e.kind === 'object_start').length).toBe(1)
    expect(events.filter(e => e.kind === 'spawn').length).toBe(1)
  })

  it('rejects unsafe object names with exit 2', () => {
    seedRun(runDir)
    const r = run(['mark-object-dispatched', runDir, '../escape', '--subagent', 'qa-object-creator', '--manifest-path', '/m', '--attempt', '1'])
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/path separators|\.\./i)
  })

  // Important review finding (checklist-2 Task 6 follow-up): a strategy-object retry books
  // its attempt from generationFor (object-provisioning/objectPendingSelection.mjs) = prior object_start count + 1 — a
  // REAL, strictly-increasing generation exactly like a scenario dispatch's. Before this fix,
  // --attempt was optional-default-1 for every mark-object-dispatched call, so a retry's
  // object_start silently defaulted to attempt 1 and got deduped against the FIRST attempt
  // (eventsLogger.mjs keys idempotency on (kind, stage, attempt, id)) — the retry was never
  // booked at all, and the 3-attempt exhaustion budget could never actually exhaust.
  describe('attempt validation (strategy objects, agentName qa-object-creator)', () => {
    it('requires --attempt: omitting it exits non-zero and names the flag', () => {
      seedRun(runDir)
      const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/--attempt/)
      expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    })

    for (const bad of ['0', '-1', 'abc', '1.5']) {
      it(`rejects --attempt ${bad} instead of coercing it to 1`, () => {
        seedRun(runDir)
        const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json', '--attempt', bad])
        expect(r.status).not.toBe(0)
        expect(r.stderr).toMatch(/--attempt/)
        expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
      })
    }

    it('accepts --generation as an alias for --attempt', () => {
      seedRun(runDir)
      const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json', '--generation', '2'])
      expect(r.status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      expect(events.filter(e => e.kind === 'object_start').map(e => e.attempt)).toEqual([2])
    })
  })

  describe('per-generation idempotency (strategy objects)', () => {
    it('generation 2 books a NEW object_start (not deduped against attempt 1)', { timeout: 45000 }, () => {
      seedRun(runDir)
      const at = (n) => ['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json', '--attempt', String(n)]
      expect(run(at(1)).status).toBe(0)
      expect(run(at(2)).status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      const starts = events.filter(e => e.kind === 'object_start')
      expect(starts).toHaveLength(2)
      expect(starts.map(e => e.attempt).sort((a, b) => a - b)).toEqual([1, 2])
    })
  })

  // Standalone files (agentName qa-standalone-file-creator) have no per-unit retry
  // generation (SKILL.md's two-step pattern) — the requirement above is scoped to
  // strategy objects only, so this dispatch shape keeps the optional default of 1.
  describe('standalone file dispatch (agentName qa-standalone-file-creator)', () => {
    it('does not require --attempt', () => {
      seedRun(runDir)
      const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-standalone-file-creator', '--manifest-path', '/abs/m.json'])
      expect(r.status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      expect(events.find(e => e.kind === 'object_start' && e.id === 'QA-Foo').attempt).toBe(1)
    })
  })
})

describe('runStage mark-scenario-dispatched', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'msd-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appends scenario_start and spawn events idempotently', () => {
    seedRun(runDir)
    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json', '--attempt', '1'])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'scenario_start' && e.id === 'scenario-01')).toBeDefined()
    expect(events.find(e => e.kind === 'spawn')).toBeDefined()
  })

  it('creates the scenario screenshots directory before dispatch', () => {
    seedRun(runDir)
    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json', '--attempt', '1'])
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'scenarios/scenario-01/screenshots'))).toBe(true)
  })

  // #374 Task 3: the attempt number is the retry budget. Coercing a missing or malformed
  // value to 1 silently mis-books the budget (every redispatch collapses onto attempt 1,
  // so the idempotency key dedupes them and the scenario appears never to have retried).
  describe('attempt validation', () => {
    it('requires --attempt: omitting it exits non-zero and names the flag', () => {
      seedRun(runDir)
      const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json'])
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/--attempt/)
    })

    for (const bad of ['0', '-1', 'abc', '1.5']) {
      it(`rejects --attempt ${bad} instead of coercing it to 1`, () => {
        seedRun(runDir)
        const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json', '--attempt', bad])
        expect(r.status).not.toBe(0)
        expect(r.stderr).toMatch(/--attempt/)
        expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
      })
    }

    it('accepts --generation as an alias for --attempt', () => {
      seedRun(runDir)
      const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json', '--generation', '2'])
      expect(r.status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      expect(events.filter(e => e.kind === 'scenario_start').map(e => e.attempt)).toEqual([2])
    })
  })

  describe('per-generation idempotency', () => {
    it('same scenario at the same generation twice yields ONE scenario_start', { timeout: 45000 }, () => {
      seedRun(runDir)
      const args = ['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json', '--attempt', '1']
      expect(run(args).status).toBe(0)
      expect(run(args).status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      expect(events.filter(e => e.kind === 'scenario_start').length).toBe(1)
      expect(events.filter(e => e.kind === 'spawn').length).toBe(1)
    })

    it('generation 2 produces a SECOND scenario_start event', { timeout: 45000 }, () => {
      seedRun(runDir)
      const at = (n) => ['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json', '--attempt', String(n)]
      expect(run(at(1)).status).toBe(0)
      expect(run(at(2)).status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      const starts = events.filter(e => e.kind === 'scenario_start')
      expect(starts).toHaveLength(2)
      expect(starts.map(e => e.attempt).sort((a, b) => a - b)).toEqual([1, 2])
    })
  })
})

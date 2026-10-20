import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const ONE_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 4 + 5000

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')

function run(args) {
  return spawnResilient(process.execPath, [RUNSTAGE, ...args], {
    encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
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

function writeManifest(path, requests) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify({ requests }))
}

function request({ unitId, generation, outputPath, agentName = 'qa-scenario-executor' }) {
  return {
    generation,
    dispatch: {
      agentName,
      args: { output_file: outputPath },
      env: { QA_BROWSER_UNIT_ID: unitId },
    },
  }
}

function markManifest(runDir, {
  unitId, agentName, generations = [1], outputPath,
}) {
  const path = join(runDir, `spawn_manifest_${agentName}.json`)
  writeManifest(path, generations.map((generation) => request({
    unitId, generation, outputPath, agentName,
  })))
  return path
}

describe('runStage mark-object-dispatched', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'mod-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appends object_start and spawn events, exits 0', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = markManifest(runDir, { unitId: 'QA-Foo', agentName: 'qa-object-creator' })
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', manifestPath, '--attempt', '1'])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'object_start' && e.id === 'QA-Foo')).toBeDefined()
    expect(events.find(e => e.kind === 'spawn' && e.subagent === 'qa-object-creator')).toBeDefined()
  })

  it('persists the exact object request output selected by unit and generation', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_objects.json')
    const outputPath = join(runDir, 'objects', 'QA-Foo', 'attempts', '2', 'result.json')
    writeManifest(manifestPath, [
      request({ unitId: 'QA-Foo', generation: 1, outputPath: '/wrong-generation.json', agentName: 'qa-object-creator' }),
      request({ unitId: 'QA-Foo', generation: 2, outputPath, agentName: 'qa-object-creator' }),
    ])

    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', manifestPath, '--attempt', '2'])

    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'object_start')).toMatchObject({ attempt: 2, output_path: outputPath })
  })

  it('rejects a spoofed standalone subagent that disagrees with the matched object request', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_objects.json')
    writeManifest(manifestPath, [request({
      unitId: 'QA-Foo', generation: 1, outputPath: join(runDir, 'test-data', 'unowned.json'),
      agentName: 'qa-object-creator',
    })])

    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-standalone-file-creator', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/subagent.*qa-standalone-file-creator.*qa-object-creator/i)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('creates the object screenshots directory before dispatch', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = markManifest(runDir, { unitId: 'QA-Foo', agentName: 'qa-object-creator' })
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', manifestPath, '--attempt', '1'])
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'objects/QA-Foo/screenshots'))).toBe(true)
  })

  it('writes objects/QA-Foo/.findings_before snapshot from strategy-test run-dir count', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const stRunDir = mkdtempSync(join(tmpdir(), 'st-'))
    writeFileSync(join(stRunDir, 'findings.jsonl'),
      JSON.stringify({ captured_at: '1' }) + '\n' + JSON.stringify({ captured_at: '2' }) + '\n')
    seedRun(runDir, { strategyTestRunDir: stRunDir })
    const manifestPath = markManifest(runDir, { unitId: 'QA-Foo', agentName: 'qa-object-creator' })
    const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', manifestPath, '--attempt', '1'])
    expect(r.status).toBe(0)
    expect(readFileSync(join(runDir, 'objects/QA-Foo/.findings_before'), 'utf8').trim()).toBe('2')
    rmSync(stRunDir, { recursive: true, force: true })
  })

  it('is idempotent: a second call at the same attempt adds no new events', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = markManifest(runDir, { unitId: 'QA-Foo', agentName: 'qa-object-creator' })
    run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', manifestPath, '--attempt', '1'])
    run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', manifestPath, '--attempt', '1'])
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.filter(e => e.kind === 'object_start').length).toBe(1)
    expect(events.filter(e => e.kind === 'spawn').length).toBe(1)
  })

  it('rejects unsafe object names with exit 2', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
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
    it('requires --attempt: omitting it exits non-zero and names the flag', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
      seedRun(runDir)
      const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json'])
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/--attempt/)
      expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    })

    for (const bad of ['0', '-1', 'abc', '1.5']) {
      it(`rejects --attempt ${bad} instead of coercing it to 1`, { timeout: ONE_SPAWN_BUDGET_MS }, () => {
        seedRun(runDir)
        const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', '/abs/m.json', '--attempt', bad])
        expect(r.status).not.toBe(0)
        expect(r.stderr).toMatch(/--attempt/)
        expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
      })
    }

    it('accepts --generation as an alias for --attempt', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
      seedRun(runDir)
      const manifestPath = markManifest(runDir, { unitId: 'QA-Foo', agentName: 'qa-object-creator', generations: [2] })
      const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', manifestPath, '--generation', '2'])
      expect(r.status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      expect(events.filter(e => e.kind === 'object_start').map(e => e.attempt)).toEqual([2])
    })
  })

  describe('per-generation idempotency (strategy objects)', () => {
    it('generation 2 books a NEW object_start (not deduped against attempt 1)', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
      seedRun(runDir)
      const manifestPath = markManifest(runDir, { unitId: 'QA-Foo', agentName: 'qa-object-creator', generations: [1, 2] })
      const at = (n) => ['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-object-creator', '--manifest-path', manifestPath, '--attempt', String(n)]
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
    it('does not require --attempt', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
      seedRun(runDir)
      const manifestPath = markManifest(runDir, { unitId: 'QA-Foo', agentName: 'qa-standalone-file-creator' })
      const r = run(['mark-object-dispatched', runDir, 'QA-Foo', '--subagent', 'qa-standalone-file-creator', '--manifest-path', manifestPath])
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

  it('appends scenario_start and spawn events idempotently', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = markManifest(runDir, { unitId: 'scenario-01', agentName: 'qa-scenario-executor' })
    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])
    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'scenario_start' && e.id === 'scenario-01')).toBeDefined()
    expect(events.find(e => e.kind === 'spawn')).toBeDefined()
  })

  it('persists the exact parallel scenario request output selected by unit and generation', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_batch.json')
    const outputPath = join(runDir, 'scenarios', 'scenario-01', 'attempts', '2', 'result.json')
    writeManifest(manifestPath, [
      request({ unitId: 'scenario-01', generation: 1, outputPath: '/wrong-generation.json' }),
      request({ unitId: 'scenario-01', generation: 2, outputPath }),
      request({ unitId: 'scenario-02', generation: 2, outputPath: '/wrong-unit.json' }),
    ])

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '2'])

    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'scenario_start')).toMatchObject({ attempt: 2, output_path: outputPath })
  })

  it('persists a serial request canonical output path', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    const outputPath = join(runDir, 'scenarios', 'scenario-01', 'result.json')
    writeManifest(manifestPath, [request({ unitId: 'scenario-01', generation: 1, outputPath })])

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'scenario_start')).toMatchObject({ output_path: outputPath })
  })

  it('fails before start or spawn when a readable manifest has no exact unit-generation request', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_batch.json')
    writeManifest(manifestPath, [
      request({ unitId: 'scenario-01', generation: 1, outputPath: '/wrong-generation.json' }),
      request({ unitId: 'scenario-02', generation: 2, outputPath: '/wrong-unit.json' }),
    ])

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '2'])

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/manifest.*scenario-01.*generation 2/i)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('uses dispatch-envelope unit identity when a top-level alias conflicts', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_batch.json')
    const conflicting = {
      ...request({ unitId: 'scenario-02', generation: 1, outputPath: '/wrong-unit.json' }),
      scenario_id: 'scenario-01',
    }
    writeManifest(manifestPath, [conflicting])

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).not.toBe(0)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('does not use a top-level unit alias when the dispatch envelope identity is absent', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    writeManifest(manifestPath, [{
      scenario_id: 'scenario-01', generation: 1,
      dispatch: { args: { output_file: join(runDir, 'scenarios', 'scenario-01', 'result.json') }, env: {} },
    }])

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).not.toBe(0)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('rejects an unrelated semantic output path before start or spawn', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    writeManifest(manifestPath, [request({
      unitId: 'scenario-01', generation: 1, outputPath: join(runDir, 'scenarios', 'scenario-02', 'result.json'),
    })])

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/output path/i)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('fails an ambiguous duplicate unit-generation match before start or spawn', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_batch.json')
    writeManifest(manifestPath, [
      request({ unitId: 'scenario-01', generation: 1, outputPath: '/first.json' }),
      request({ unitId: 'scenario-01', generation: 1, outputPath: '/second.json' }),
    ])

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/ambiguous/i)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('fails before start or spawn when an exact request carries an empty output_file', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    writeManifest(manifestPath, [request({ unitId: 'scenario-01', generation: 1, outputPath: '' })])

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/output_file/i)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('propagates a readable malformed manifest before start or spawn', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    writeFileSync(manifestPath, '{"requests":')

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain(manifestPath)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('treats a readable null manifest as invalid rather than missing', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    writeFileSync(manifestPath, 'null')

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/manifest.*scenario-01.*generation 1/i)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('keeps exact-request compatibility when the manifest intentionally omits output_file', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = markManifest(runDir, { unitId: 'scenario-01', agentName: 'qa-scenario-executor' })

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])

    expect(r.status).toBe(0)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.find(e => e.kind === 'scenario_start')).not.toHaveProperty('output_path')
  })

  it('requires a manifest path when no explicit internal output path is supplied', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)

    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--attempt', '1'])

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/manifest path/i)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('creates the scenario screenshots directory before dispatch', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun(runDir)
    const manifestPath = markManifest(runDir, { unitId: 'scenario-01', agentName: 'qa-scenario-executor' })
    const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'scenarios/scenario-01/screenshots'))).toBe(true)
  })

  // #374 Task 3: the attempt number is the retry budget. Coercing a missing or malformed
  // value to 1 silently mis-books the budget (every redispatch collapses onto attempt 1,
  // so the idempotency key dedupes them and the scenario appears never to have retried).
  describe('attempt validation', () => {
    it('requires --attempt: omitting it exits non-zero and names the flag', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
      seedRun(runDir)
      const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json'])
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/--attempt/)
    })

    for (const bad of ['0', '-1', 'abc', '1.5']) {
      it(`rejects --attempt ${bad} instead of coercing it to 1`, { timeout: ONE_SPAWN_BUDGET_MS }, () => {
        seedRun(runDir)
        const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', '/m.json', '--attempt', bad])
        expect(r.status).not.toBe(0)
        expect(r.stderr).toMatch(/--attempt/)
        expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
      })
    }

    it('accepts --generation as an alias for --attempt', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
      seedRun(runDir)
      const manifestPath = markManifest(runDir, { unitId: 'scenario-01', agentName: 'qa-scenario-executor', generations: [2] })
      const r = run(['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--generation', '2'])
      expect(r.status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      expect(events.filter(e => e.kind === 'scenario_start').map(e => e.attempt)).toEqual([2])
    })
  })

  describe('per-generation idempotency', () => {
    it('same scenario at the same generation twice yields ONE scenario_start', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
      seedRun(runDir)
      const manifestPath = markManifest(runDir, { unitId: 'scenario-01', agentName: 'qa-scenario-executor' })
      const args = ['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1']
      expect(run(args).status).toBe(0)
      expect(run(args).status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      expect(events.filter(e => e.kind === 'scenario_start').length).toBe(1)
      expect(events.filter(e => e.kind === 'spawn').length).toBe(1)
    })

    it('generation 2 produces a SECOND scenario_start event', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
      seedRun(runDir)
      const manifestPath = markManifest(runDir, { unitId: 'scenario-01', agentName: 'qa-scenario-executor', generations: [1, 2] })
      const at = (n) => ['mark-scenario-dispatched', runDir, 'scenario-01', '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', String(n)]
      expect(run(at(1)).status).toBe(0)
      expect(run(at(2)).status).toBe(0)
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      const starts = events.filter(e => e.kind === 'scenario_start')
      expect(starts).toHaveLength(2)
      expect(starts.map(e => e.attempt).sort((a, b) => a - b)).toEqual([1, 2])
    })
  })
})

it('freezes prose attempt authority at the real dispatch admission before a terminal verdict', { timeout: ONE_SPAWN_BUDGET_MS }, async () => {
  const { proseFixture, approveProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
  const { initializeProgressStore } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { checkpointPresentationSha256 } = await import('../../lib/test-plan/checkpointPresentation.mjs')
  const ctx = proseFixture(), unitId = ctx.coverageManifest.execution_units[0].id
  const runDir = mkdtempSync(join(tmpdir(), 'prose-real-admission-'))
  try {
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context/qa_plan_input.md'), ctx.sourcePlanBytes)
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(ctx.coverageManifest))
    await initializeProgressStore(runDir, ctx)
    await approveProseFixture(runDir, ctx, { run_id: 'R', stages: { execution: { status: 'pending' } }, scenarios: [{ id: unitId, status: 'pending' }] })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'R' }))
    const manifestPath = join(runDir, 'spawn_manifest_prose.json')
    writeManifest(manifestPath, [{ ...request({ unitId, generation: 1 }), checkpoint_presentation_sha256: checkpointPresentationSha256(ctx.checkpointPresentation), checkpoint_snapshot_sha256: JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).user_plan_approved_snapshot_sha256 }])
    const result = run(['mark-scenario-dispatched', runDir, unitId, '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '1'])
    expect(result.status, result.stderr).toBe(0)
    const authorityPath = join(runDir, 'scenarios', unitId, 'attempts/1/checkpoint_authority.json')
    expect(JSON.parse(readFileSync(authorityPath, 'utf8'))).toMatchObject({ unit_id: unitId, generation: 1, checkpoint_presentation_sha256: checkpointPresentationSha256(ctx.checkpointPresentation) })
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.some((e) => e.kind === 'scenario_start' && e.id === unitId)).toBe(true)
  } finally { rmSync(runDir, { recursive: true, force: true }) }
})

/**
 * Tests for showStatus.mjs — run status renderer (Block 3).
 *
 * Tests cover:
 *   - formatStageTable: pure stage-status table renderer
 *   - formatScenarioTable: pure per-scenario table with meta enrichment
 *   - buildStatusJson: pure JSON status object builder
 *   - CLI integration: subprocess smoke test for exit codes and --json flag
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const SHOW_STATUS_PATH = resolve(SCRIPT_DIR, '../lib/showStatus.mjs')
const NODE = process.execPath

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeTask(overrides = {}) {
  const base = defaultTask('TEST-STATUS-1', '/qa_plan.md', 'https://example.com', 'testuser')
  return {
    ...base,
    status: 'in_progress',
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: '2024-01-01T00:00:00Z', completed_at: '2024-01-01T00:01:00Z' },
      knowledge_retrieval: { status: 'completed', started_at: null, completed_at: null },
      execution: { status: 'in_progress', started_at: null, completed_at: null },
    },
    scenarios: [
      { id: 'scenario-01', title: 'Login', priority: 'P1', status: 'pass', steps_pass: 3 },
      { id: 'scenario-02', title: 'Upload file', priority: 'P2', status: 'fail', steps_pass: 1 },
      { id: 'scenario-03', title: 'Dashboard view', priority: 'P1', status: 'degraded', steps_pass: 2 },
    ],
    ...overrides,
  }
}

function makeRun(overrides = {}) {
  return { ...defaultRun('TEST-STATUS-1'), last_active_stage: 'execution', ...overrides }
}

function makeMetas() {
  return {
    'scenario-01': { scenario_id: 'scenario-01', wiki_articles: 3, lessons_in: 0, lessons_out: 1, fallback_used: false, agent_runtime: 'copilot' },
    'scenario-03': { scenario_id: 'scenario-03', wiki_articles: 2, lessons_in: 1, lessons_out: 0, fallback_used: true, agent_runtime: 'general-purpose' },
  }
}

import { formatStageTable, formatScenarioTable, buildStatusJson } from '../lib/showStatus.mjs'

// ---------------------------------------------------------------------------
// formatStageTable
// ---------------------------------------------------------------------------

describe('formatStageTable', () => {
  it('renders a row for each stage with its status', () => {
    
    const task = makeTask()
    const output = formatStageTable(task)
    expect(output).toContain('init')
    expect(output).toContain('completed')
    expect(output).toContain('execution')
    expect(output).toContain('in_progress')
  })

  it('renders pending stages too', () => {
    
    const task = makeTask()
    const output = formatStageTable(task)
    expect(output).toContain('pending')
  })

  it('returns a string', () => {
    
    expect(typeof formatStageTable(makeTask())).toBe('string')
  })
})

// ---------------------------------------------------------------------------
// formatScenarioTable
// ---------------------------------------------------------------------------

describe('formatScenarioTable', () => {
  it('renders a row per scenario with id, title, status', () => {
    
    const output = formatScenarioTable(makeTask(), makeMetas())
    expect(output).toContain('scenario-01')
    expect(output).toContain('Login')
    expect(output).toContain('pass')
    expect(output).toContain('scenario-02')
    expect(output).toContain('Upload file')
    expect(output).toContain('fail')
  })

  it('marks degraded scenarios visibly', () => {
    
    const output = formatScenarioTable(makeTask(), makeMetas())
    expect(output).toContain('degraded')
    expect(output).toContain('scenario-03')
  })

  it('shows wiki_articles from meta when available', () => {
    
    const output = formatScenarioTable(makeTask(), makeMetas())
    // scenario-01 has wiki_articles: 3
    expect(output).toContain('3')
  })

  it('handles missing meta gracefully (no crash)', () => {
    
    expect(() => formatScenarioTable(makeTask(), {})).not.toThrow()
  })

  it('handles empty scenarios array', () => {
    
    const task = makeTask({ scenarios: [] })
    expect(() => formatScenarioTable(task, {})).not.toThrow()
  })
})

// ---------------------------------------------------------------------------
// buildStatusJson
// ---------------------------------------------------------------------------

describe('buildStatusJson', () => {
  it('returns an object with run_id, status, stages, scenarios', () => {
    
    const result = buildStatusJson(makeTask(), makeRun(), makeMetas())
    expect(result.run_id).toBe('TEST-STATUS-1')
    expect(result.status).toBeDefined()
    expect(Array.isArray(result.stages)).toBe(true)
    expect(Array.isArray(result.scenarios)).toBe(true)
  })

  it('embeds wiki_articles and fallback_used from meta in each scenario entry', () => {
    
    const result = buildStatusJson(makeTask(), makeRun(), makeMetas())
    const s1 = result.scenarios.find((s) => s.id === 'scenario-01')
    expect(s1.wiki_articles).toBe(3)
    expect(s1.fallback_used).toBe(false)
    const s3 = result.scenarios.find((s) => s.id === 'scenario-03')
    expect(s3.fallback_used).toBe(true)
  })

  it('handles scenarios with no meta (wiki_articles defaults to null or 0)', () => {
    
    const result = buildStatusJson(makeTask(), makeRun(), {})
    const s2 = result.scenarios.find((s) => s.id === 'scenario-02')
    // No meta → wiki_articles should be null or 0, not throw
    expect(s2.wiki_articles === null || s2.wiki_articles === 0).toBe(true)
  })

  it('last_active_stage is not present in the output (field was removed)', () => {
    const result = buildStatusJson(makeTask(), makeRun(), {})
    expect(result).not.toHaveProperty('last_active_stage')
  })
})

// ---------------------------------------------------------------------------
// CLI smoke test
// ---------------------------------------------------------------------------

describe('showStatus CLI', () => {
  it('exits 0 and prints run info when run dir is valid', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })

    const task = makeTask()
    const run = makeRun()
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

    const result = spawnSync(NODE, [SHOW_STATUS_PATH, runDir], {
      env: { ...process.env },
      timeout: 10000,
    })

    expect(result.status).toBe(0)
    const output = result.stdout.toString()
    expect(output).toContain('TEST-STATUS-1')
  })

  it('exits 1 with error message when run dir has no task.json', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-empty-'))

    const result = spawnSync(NODE, [SHOW_STATUS_PATH, runDir], {
      env: { ...process.env },
      timeout: 10000,
    })

    expect(result.status).toBe(1)
  })

  it('--json flag outputs valid JSON containing run_id', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-json-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })

    const task = makeTask()
    const run = makeRun()
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

    const result = spawnSync(NODE, [SHOW_STATUS_PATH, runDir, '--json'], {
      env: { ...process.env },
      timeout: 10000,
    })

    expect(result.status).toBe(0)
    const parsed = JSON.parse(result.stdout.toString())
    expect(parsed.run_id).toBe('TEST-STATUS-1')
    expect(Array.isArray(parsed.scenarios)).toBe(true)
    expect(Array.isArray(parsed.stages)).toBe(true)
  })

  it('enriches scenario rows with meta when scenarios/<id>/meta.json present', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-meta-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })

    const task = makeTask()
    const run = makeRun()
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
    writeFileSync(
      join(runDir, 'scenarios/scenario-01/meta.json'),
      JSON.stringify({ scenario_id: 'scenario-01', wiki_articles: 5, lessons_in: 2, fallback_used: false }),
    )

    const result = spawnSync(NODE, [SHOW_STATUS_PATH, runDir, '--json'], {
      env: { ...process.env },
      timeout: 10000,
    })

    expect(result.status).toBe(0)
    const parsed = JSON.parse(result.stdout.toString())
    const s1 = parsed.scenarios.find((s) => s.id === 'scenario-01')
    expect(s1.wiki_articles).toBe(5)
  })
})

describe('showStatus (per-unit rework)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ss-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function seed() {
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      run_id: 'R', status: 'in_progress',
      stages: { object_creation: { status: 'in_progress' }, execution: { status: 'pending' } },
      scenarios: [{ id: 'scenario-01', title: 'one', status: 'pass', steps_pass: 3 }],
    }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00Z' }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [
        { name: 'QA-Foo', status: 'created' },
        { name: 'QA-Bar', status: 'partial', errors: [{ component: 'cg', code: 'X', message: 'm' }] },
      ],
      standalone_files: [],
    }))
    mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Foo/meta.json'), JSON.stringify({ object_name: 'QA-Foo', agent_runtime: 'claude' }))
    writeFileSync(join(runDir, 'run_usage.json'), JSON.stringify({
      totals: { total_tokens: 1234, tool_uses: 7, duration_ms: 9999 },
      coverage_status: 'partial',
    }))
  }

  it('prints an Objects table with error counts', () => {
    seed()
    const r = spawnSync(NODE, [SHOW_STATUS_PATH, runDir], { encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Objects:/)
    expect(r.stdout).toMatch(/QA-Foo/)
    expect(r.stdout).toMatch(/QA-Bar/)
    expect(r.stdout).toMatch(/errors:1/)
  })

  it('prints run_usage totals', () => {
    seed()
    const r = spawnSync(NODE, [SHOW_STATUS_PATH, runDir], { encoding: 'utf8' })
    expect(r.stdout).toMatch(/Tokens:\s*1234/)
    expect(r.stdout).toMatch(/Tool uses:\s*7/)
  })

  it('re-aggregates usage from unit sidecars when run_usage.json is absent', () => {
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      run_id: 'R', status: 'in_progress',
      stages: { object_creation: { status: 'in_progress' } },
      scenarios: [],
    }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00Z' }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'QA-Foo', status: 'in_progress' }],
      standalone_files: [],
    }))
    mkdirSync(join(runDir, 'objects/QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects/QA-Foo/usage.json'), JSON.stringify({
      input_tokens: 400, output_tokens: 200, tool_uses: 12, duration_ms: 3000,
    }))
    const r = spawnSync(NODE, [SHOW_STATUS_PATH, runDir], { encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Tokens:\s*600/)
    const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
    expect(usage.totals.total_tokens).toBe(600)
    expect(usage.canonical).toBeUndefined()
  })
})

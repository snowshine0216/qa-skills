// Task 6 — surface per-check statuses in showStatus.mjs's --json output.
// buildStatusJson stays pure (I/O — reading each scenario's result.json — lives in main()).
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/run-context/workflowState.mjs'
import { buildStatusJson } from '../lib/run-context/showStatus.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const SHOW_STATUS_PATH = resolve(SCRIPT_DIR, '../lib/run-context/showStatus.mjs')
const NODE = process.execPath

function makeTask(overrides = {}) {
  const base = defaultTask('TEST-STATUS-CHECKS', '/qa_plan.md', 'https://example.com', 'testuser')
  return {
    ...base,
    status: 'in_progress',
    scenarios: [
      { id: 'scenario-01--Library-Report--authoring', title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 2 },
    ],
    ...overrides,
  }
}

function makeRun(overrides = {}) {
  return { ...defaultRun('TEST-STATUS-CHECKS'), last_active_stage: 'execution', ...overrides }
}

const CHECK_RESULTS = [
  { check_id: 'check-date', status: 'pass', dimension: 'metric-data-type', value: 'Date', coverage_depth: 'master' },
  { check_id: 'check-string', status: 'pending', dimension: 'metric-data-type', value: 'String', coverage_depth: 'master' },
]

describe('buildStatusJson — per-check status surfacing', () => {
  it('adds a checks[] array to each scenario entry from checkResultsById', () => {
    const result = buildStatusJson(makeTask(), makeRun(), {}, { 'scenario-01--Library-Report--authoring': CHECK_RESULTS })
    const s1 = result.scenarios.find((s) => s.id === 'scenario-01--Library-Report--authoring')
    expect(s1.checks).toEqual(CHECK_RESULTS)
  })

  it('defaults to an empty checks[] array for a v1 scenario with no check results', () => {
    const result = buildStatusJson(makeTask(), makeRun(), {}, {})
    const s1 = result.scenarios.find((s) => s.id === 'scenario-01--Library-Report--authoring')
    expect(s1.checks).toEqual([])
  })

  it('remains backward-compatible when checkResultsById is omitted entirely', () => {
    const result = buildStatusJson(makeTask(), makeRun(), {})
    const s1 = result.scenarios.find((s) => s.id === 'scenario-01--Library-Report--authoring')
    expect(s1.checks).toEqual([])
    expect(s1.id).toBe('scenario-01--Library-Report--authoring')
  })
})

describe('showStatus CLI — --json surfaces check_results from result.json', () => {
  it('includes each scenario\'s check_results (from result.json) in the checks[] field', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-checks-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      const unitId = 'scenario-01--Library-Report--authoring'
      mkdirSync(join(runDir, 'scenarios', unitId), { recursive: true })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(makeTask()))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))
      writeFileSync(join(runDir, 'scenarios', unitId, 'result.json'), JSON.stringify({
        scenario_id: unitId, status: 'pass', steps_total: 2, steps_pass: 2,
        check_results: CHECK_RESULTS,
      }))

      const result = spawnSync(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: 10000 })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      const s1 = parsed.scenarios.find((s) => s.id === unitId)
      expect(s1.checks).toEqual(CHECK_RESULTS)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('a v1 scenario (no result.json check_results) reports an empty checks[] array, not a crash', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-checks-v1-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(makeTask()))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))

      const result = spawnSync(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: 10000 })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      const s1 = parsed.scenarios.find((s) => s.id === 'scenario-01--Library-Report--authoring')
      expect(s1.checks).toEqual([])
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })
})

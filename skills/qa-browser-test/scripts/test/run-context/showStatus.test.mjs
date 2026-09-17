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
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const SHOW_STATUS_PATH = resolve(SCRIPT_DIR, '../../lib/run-context/showStatus.mjs')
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

import { formatStageTable, formatScenarioTable, buildStatusJson, buildCoverageSummary, buildSetupStepsCounts } from '../../lib/run-context/showStatus.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS
const ONE_SPAWN_BUDGET_MS = 65000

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
  it('exits 0 and prints run info when run dir is valid', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })

    const task = makeTask()
    const run = makeRun()
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

    const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], {
      env: { ...process.env },
      timeout: NODE_TIMEOUT_MS,
    })

    expect(result.status).toBe(0)
    const output = result.stdout.toString()
    expect(output).toContain('TEST-STATUS-1')
  })

  it('exits 1 with error message when run dir has no task.json', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-empty-'))

    const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], {
      env: { ...process.env },
      timeout: NODE_TIMEOUT_MS,
    })

    expect(result.status).toBe(1)
  })

  it('--json flag outputs valid JSON containing run_id', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-json-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })

    const task = makeTask()
    const run = makeRun()
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

    const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], {
      env: { ...process.env },
      timeout: NODE_TIMEOUT_MS,
    })

    expect(result.status).toBe(0)
    const parsed = JSON.parse(result.stdout.toString())
    expect(parsed.run_id).toBe('TEST-STATUS-1')
    expect(Array.isArray(parsed.scenarios)).toBe(true)
    expect(Array.isArray(parsed.stages)).toBe(true)
  })

  it('enriches scenario rows with meta when scenarios/<id>/meta.json present', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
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

    const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], {
      env: { ...process.env },
      timeout: NODE_TIMEOUT_MS,
    })

    expect(result.status).toBe(0)
    const parsed = JSON.parse(result.stdout.toString())
    const s1 = parsed.scenarios.find((s) => s.id === 'scenario-01')
    expect(s1.wiki_articles).toBe(5)
  })
})

// ── Review follow-up (fix A2, Task 3 review) — showStatus's ambient pre-stage ──
// reconcileFromDisk() call (main(), just above task.json read) wraps every
// non-LEGACY_LAYOUT error in a catch-all that silently continues with stale
// state. V2_MANIFEST_REQUIRED — a drifted v2 run whose frozen manifest is
// missing/unreadable — used to vanish into that catch-all with zero trace: the
// operator had no idea reconcile was skipped. It must now print a clearly
// visible warning to stderr and continue read-only exactly as before (Status
// still renders from whatever is already on disk).
describe('showStatus CLI — surfaces V2_MANIFEST_REQUIRED reconcile-skip (fix A2, Task 3 review)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ss-v2drift-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('prints a visible ⚠ warning to stderr and still renders status read-only', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      run_id: 'R', status: 'in_progress',
      stages: { execution: { status: 'in_progress' } },
      scenarios: [{ id: 'scenario-04--Library-Report--authoring', title: 'A', status: 'pending', steps_pass: 0 }],
    }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'R', strategy_test_run_dir: '/st', started_at: '2026-05-04T00:00:00Z' }))
    // Deliberately: no coverage_execution_manifest.json — reconcileFromDisk (called
    // ambiently at showStatus's entry) fails closed with V2_MANIFEST_REQUIRED.

    const r = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

    expect(r.stderr).toMatch(/⚠ reconcile skipped: V2_MANIFEST_REQUIRED/)
    expect(r.stderr).toMatch(/V2_MANIFEST_REQUIRED: this run carries a coverage-contract v2 identity/)
    // Status still renders read-only from stale/on-disk state, exactly as before.
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Run: R/)
  })

  it('other reconcile error codes keep current behavior (no warning line, non-fatal continue)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    // A LEGACY_LAYOUT error keeps its own distinct exit-2 + stderr-message
    // handling — this test pins that the new V2_MANIFEST_REQUIRED branch does
    // not swallow or alter that pre-existing path.
    writeFileSync(join(runDir, 'object_result_foo.json'), JSON.stringify({ status: 'created' }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'R', status: 'in_progress', stages: {}, scenarios: [] }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'R', started_at: '2026-05-04T00:00:00Z' }))

    const r = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/LEGACY_LAYOUT/)
    expect(r.stderr).not.toMatch(/⚠ reconcile skipped/)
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

  it('prints an Objects table with error counts', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seed()
    const r = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Objects:/)
    expect(r.stdout).toMatch(/QA-Foo/)
    expect(r.stdout).toMatch(/QA-Bar/)
    expect(r.stdout).toMatch(/errors:1/)
  })

  it('prints run_usage totals', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seed()
    const r = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(r.stdout).toMatch(/Tokens:\s*1234/)
    expect(r.stdout).toMatch(/Tool uses:\s*7/)
  })

  it('re-aggregates usage from unit sidecars when run_usage.json is absent', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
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
    const r = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Tokens:\s*600/)
    const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
    expect(usage.totals.total_tokens).toBe(600)
    expect(usage.canonical).toBeUndefined()
  })
})

// ---------------------------------------------------------------------------
// Task 8 — three-level coverage summary (source scenarios / units / checks)
// ---------------------------------------------------------------------------

const V2_MANIFEST = {
  source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
  execution_units: [
    { id: 'scenario-01--Library-Report--authoring', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
    { id: 'scenario-01--Library-Report--consumption', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
  ],
  checks: [
    { check_id: 'check-date', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture', coverage_depth: 'master', status_kind: 'required' },
    { check_id: 'check-date-canary', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--consumption', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture', coverage_depth: 'secondary', status_kind: 'canary' },
  ],
}

const V2_CHECK_RESULTS = [
  { check_id: 'check-date', status: 'pass', dimension: 'metric-data-type', value: 'Date', coverage_depth: 'master', status_kind: 'required', evidence: 'observed Date formats correctly' },
  { check_id: 'check-date-canary', status: 'pass', dimension: 'metric-data-type', value: 'Date', coverage_depth: 'secondary', status_kind: 'canary', evidence: 'observed Date parity ok' },
]

describe('buildSetupStepsCounts', () => {
  it('sums setup_steps across v2 units — total and done', () => {
    const scenarios = [
      { id: 'u1', setup_steps: [{ action: 'Navigate', done: true }, { action: 'Open fixture', done: false }] },
      { id: 'u2', setup_steps: [{ action: 'Sign in', done: true }] },
    ]
    expect(buildSetupStepsCounts(scenarios)).toEqual({ total: 3, done: 2 })
  })

  it('returns zero counts for v1 scenarios (no setup_steps field)', () => {
    const scenarios = [{ id: 'scenario-01', steps: [{ action: 'a', done: true }] }]
    expect(buildSetupStepsCounts(scenarios)).toEqual({ total: 0, done: 0 })
  })

  it('handles an empty/undefined scenario list', () => {
    expect(buildSetupStepsCounts([])).toEqual({ total: 0, done: 0 })
    expect(buildSetupStepsCounts(undefined)).toEqual({ total: 0, done: 0 })
  })
})

describe('buildCoverageSummary', () => {
  it('returns null when there is no v2 manifest (v1 run)', () => {
    expect(buildCoverageSummary({ manifest: null, checkResults: [] })).toBeNull()
  })

  it('merges aggregateStatus with setup-step counts for a v2 run', () => {
    const summary = buildCoverageSummary({
      manifest: V2_MANIFEST, checkResults: V2_CHECK_RESULTS, setupSteps: { total: 4, done: 4 },
    })
    expect(summary.status).toBe('pass_with_parity')
    expect(summary.counts.source_scenarios).toBe(1)
    expect(summary.counts.browser_units).toBe(2)
    expect(summary.counts.unsupported_units).toBe(0)
    expect(summary.counts.master_checks).toBe(1)
    expect(summary.counts.parity_canaries).toBe(1)
    expect(summary.counts.setup_steps_total).toBe(4)
    expect(summary.counts.setup_steps_done).toBe(4)
    expect(summary.review_waived).toBe(false)
  })

  it('surfaces review_waived: true when a waiver record is passed, without changing status', () => {
    const summary = buildCoverageSummary({
      manifest: V2_MANIFEST, checkResults: V2_CHECK_RESULTS,
      reviewWaiver: { operator: 'harry', timestamp: '2026-07-15T00:00:00Z', findings: [], manifest_hash: 'a', review_hash: 'b' },
    })
    expect(summary.review_waived).toBe(true)
    expect(summary.status).toBe('pass_with_parity')
  })

  it('defaults setup_steps counts to zero when omitted', () => {
    const summary = buildCoverageSummary({ manifest: V2_MANIFEST, checkResults: V2_CHECK_RESULTS })
    expect(summary.counts.setup_steps_total).toBe(0)
    expect(summary.counts.setup_steps_done).toBe(0)
  })
})

describe('buildStatusJson — coverage field (Task 8)', () => {
  it('embeds a coverage summary when one is passed', () => {
    const coverage = buildCoverageSummary({ manifest: V2_MANIFEST, checkResults: V2_CHECK_RESULTS })
    const result = buildStatusJson(makeTask(), makeRun(), {}, {}, coverage)
    expect(result.coverage.status).toBe('pass_with_parity')
  })

  it('coverage is null for a v1 run (backward compatible, no 5th arg)', () => {
    const result = buildStatusJson(makeTask(), makeRun(), {})
    expect(result.coverage).toBeNull()
  })
})

const V2_TEST_PROGRESS = `# Test Progress — TEST-STATUS-COVERAGE

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 1
- Completed: 0
- Failed: 0
- Pending: 1

## Scenarios

<!-- unit: scenario-01--Library-Report--authoring -->
### scenario-01--Library-Report--authoring — Metric formatting (Library-Report/authoring)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** QA-Fixture
**Depends on:** (none)

**Setup:**
1. [x] Navigate to QA-Fixture and open it for authoring

**Checks:**
- [x] \`check-date\` metric-data-type = Date (fixture: QA-Fixture)

<!-- unit: scenario-01--Library-Report--consumption -->
### scenario-01--Library-Report--consumption — Metric formatting (Library-Report/consumption)
**Status:** ⏳ Pending
**Coverage depth:** secondary
**Fixture:** QA-Fixture
**Depends on:** scenario-01--Library-Report--authoring (requires_artifact)

**Setup:**
1. [x] Open QA-Fixture for consumption

**Checks:**
- [x] \`check-date-canary\` metric-data-type = Date (fixture: QA-Fixture)
`

describe('showStatus CLI — coverage summary (Task 8)', () => {
  it('--json reports coverage.status/counts/review_waived from a v2 manifest + test_progress.md + check_results', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-coverage-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      const authoringId = 'scenario-01--Library-Report--authoring'
      const consumptionId = 'scenario-01--Library-Report--consumption'
      mkdirSync(join(runDir, 'scenarios', authoringId), { recursive: true })
      mkdirSync(join(runDir, 'scenarios', consumptionId), { recursive: true })

      const task = makeTask({
        scenarios: [
          { id: authoringId, title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 1 },
          { id: consumptionId, title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 1 },
        ],
      })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(V2_MANIFEST))
      writeFileSync(join(runDir, 'test_progress.md'), V2_TEST_PROGRESS)
      writeFileSync(join(runDir, 'scenarios', authoringId, 'result.json'), JSON.stringify({
        scenario_id: authoringId, status: 'pass', steps_total: 1, steps_pass: 1,
        check_results: [V2_CHECK_RESULTS[0]],
      }))
      writeFileSync(join(runDir, 'scenarios', consumptionId, 'result.json'), JSON.stringify({
        scenario_id: consumptionId, status: 'pass', steps_total: 1, steps_pass: 1,
        check_results: [V2_CHECK_RESULTS[1]],
      }))

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      expect(parsed.coverage.status).toBe('pass_with_parity')
      expect(parsed.coverage.counts.source_scenarios).toBe(1)
      expect(parsed.coverage.counts.browser_units).toBe(2)
      expect(parsed.coverage.counts.master_checks).toBe(1)
      expect(parsed.coverage.counts.parity_canaries).toBe(1)
      expect(parsed.coverage.counts.setup_steps_total).toBe(2)
      expect(parsed.coverage.counts.setup_steps_done).toBe(2)
      expect(parsed.coverage.review_waived).toBe(false)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('--json surfaces review_waived: true when review_waiver.json is present on disk', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-coverage-waiver-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      const authoringId = 'scenario-01--Library-Report--authoring'
      const consumptionId = 'scenario-01--Library-Report--consumption'
      mkdirSync(join(runDir, 'scenarios', authoringId), { recursive: true })
      mkdirSync(join(runDir, 'scenarios', consumptionId), { recursive: true })

      const task = makeTask({
        scenarios: [
          { id: authoringId, title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 1 },
          { id: consumptionId, title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 1 },
        ],
      })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(V2_MANIFEST))
      writeFileSync(join(runDir, 'review_waiver.json'), JSON.stringify({
        operator: 'harry', timestamp: '2026-07-15T00:00:00Z', findings: [], manifest_hash: 'a', review_hash: 'b',
      }))
      writeFileSync(join(runDir, 'scenarios', authoringId, 'result.json'), JSON.stringify({
        scenario_id: authoringId, status: 'pass', steps_total: 1, steps_pass: 1,
        check_results: [V2_CHECK_RESULTS[0]],
      }))
      writeFileSync(join(runDir, 'scenarios', consumptionId, 'result.json'), JSON.stringify({
        scenario_id: consumptionId, status: 'pass', steps_total: 1, steps_pass: 1,
        check_results: [V2_CHECK_RESULTS[1]],
      }))

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      expect(parsed.coverage.review_waived).toBe(true)
      expect(parsed.coverage.status).toBe('pass_with_parity')
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('coverage is null in --json output for a v1 run (no coverage_execution_manifest.json)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-coverage-v1-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(makeTask()))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      expect(parsed.coverage).toBeNull()
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('plain-text mode prints a Coverage: line with status and denominators for a v2 run', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-coverage-text-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      const authoringId = 'scenario-01--Library-Report--authoring'
      const consumptionId = 'scenario-01--Library-Report--consumption'
      mkdirSync(join(runDir, 'scenarios', authoringId), { recursive: true })
      mkdirSync(join(runDir, 'scenarios', consumptionId), { recursive: true })

      const task = makeTask({
        scenarios: [
          { id: authoringId, title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 1 },
          { id: consumptionId, title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 1 },
        ],
      })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(V2_MANIFEST))
      writeFileSync(join(runDir, 'test_progress.md'), V2_TEST_PROGRESS)
      writeFileSync(join(runDir, 'scenarios', authoringId, 'result.json'), JSON.stringify({
        scenario_id: authoringId, status: 'pass', steps_total: 1, steps_pass: 1,
        check_results: [V2_CHECK_RESULTS[0]],
      }))
      writeFileSync(join(runDir, 'scenarios', consumptionId, 'result.json'), JSON.stringify({
        scenario_id: consumptionId, status: 'pass', steps_total: 1, steps_pass: 1,
        check_results: [V2_CHECK_RESULTS[1]],
      }))

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const out = result.stdout.toString()
      expect(out).toMatch(/Coverage:\s*pass_with_parity/)
      expect(out).toMatch(/source_scenarios:\s*1/)
      expect(out).toMatch(/master_checks:\s*1/)
      expect(out).toMatch(/parity_canaries:\s*1/)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  // Ship-review P0 fix 3 — a PRESENT but corrupt/unparseable manifest must never look
  // like "no v2 run" (which is what a genuinely-absent manifest means).
  it('--json surfaces a non-null coverage error when coverage_execution_manifest.json is present but corrupt/unparseable (does not silently look like a v1 run)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-coverage-corrupt-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(makeTask()))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))
      // Deliberately truncated/invalid JSON — simulates a crash mid-write or disk corruption.
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{ not valid json')

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      expect(parsed.coverage).not.toBeNull()
      expect(parsed.coverage.status).toBe('error')
      expect(parsed.coverage.error).toMatch(/coverage_execution_manifest\.json/)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('plain-text mode surfaces a Coverage: ERROR line (not silence) for a corrupt manifest, and does not crash the process', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-coverage-corrupt-text-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(makeTask()))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{ not valid json')

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const combined = result.stdout.toString() + result.stderr.toString()
      expect(combined).toMatch(/Coverage:\s*ERROR/)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('coverage stays null (regression guard, unchanged) when coverage_execution_manifest.json is genuinely absent', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-coverage-absent-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(makeTask()))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      expect(parsed.coverage).toBeNull()
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })
})

const TWO_SPAWN_BUDGET_MS = 85000
const MINTED = '20260916T100000Z-abcdef12'
const REVIEW_DIR = 'invalidated-review-20260910T004319Z-395414fb'

function seedFeatureInvalidationLayout(tmp) {
  const featureRoot = join(tmp, 'BCIN-S4')
  const mintedDir = join(featureRoot, 'runs', MINTED)
  mkdirSync(mintedDir, { recursive: true })
  writeFileSync(join(mintedDir, 'task.json'), JSON.stringify(makeTask({ run_id: 'BCIN-S4', status: 'completed' })))
  writeFileSync(join(mintedDir, 'run.json'), JSON.stringify({
    ...defaultRun('BCIN-S4'), finalized_at: '2026-09-16T09:00:00.000Z',
  }))
  const strategyDir = join(featureRoot, 'runs', 'strategy-test')
  mkdirSync(strategyDir, { recursive: true })
  writeFileSync(join(strategyDir, 'task.json'), JSON.stringify({ run_id: 'BCIN-S4', status: 'completed' }))
  writeFileSync(join(strategyDir, 'run.json'), JSON.stringify({
    run_id: 'BCIN-S4',
    finalized_at: '2026-09-16T09:00:00.000Z',
    strategy_test_run_dir: '/x/runs/20260910T023603Z-b2889212/strategy-test/BCIN-S4',
  }))
  const legacyDir = join(featureRoot, 'runs', 'legacy-BCIN-S4')
  mkdirSync(legacyDir, { recursive: true })
  writeFileSync(join(legacyDir, 'task.json'), JSON.stringify({ run_id: 'BCIN-S4', status: 'completed' }))
  writeFileSync(join(legacyDir, 'run.json'), JSON.stringify({
    run_id: 'BCIN-S4',
    finalized_at: '2026-09-16T09:00:00.000Z',
    strategy_test_run_dir: 'output/strategy-test/runs/BCIN-S4',
  }))
  mkdirSync(join(featureRoot, REVIEW_DIR), { recursive: true })
  writeFileSync(join(featureRoot, REVIEW_DIR, 'MOVED.md'), 'moved\n')
  return { featureRoot, mintedDir }
}

describe('showStatus invalidation', () => {
  it('prints an Invalidated runs section listing legacy dirs apart from the current run, omits migration-minted legacy-* runs, and lists them in --json', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ss-inv-list-'))
    const { mintedDir } = seedFeatureInvalidationLayout(tmp)
    const plain = spawnResilient(NODE, [SHOW_STATUS_PATH, mintedDir], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(plain.status, plain.stderr).toBe(0)
    expect(plain.stdout).toMatch(/Invalidated runs:/)
    expect(plain.stdout).toMatch(/strategy-test\s+invalidated \(legacy\)\s+renamed_run_dir/)
    expect(plain.stdout).toMatch(/invalidated-review-20260910T004319Z-395414fb\s+invalidated \(legacy\)\s+moved_md/)
    expect(plain.stdout).not.toMatch(/legacy-BCIN-S4/)
    expect(plain.stdout).not.toMatch(/Invalidated: /)

    const json = spawnResilient(NODE, [SHOW_STATUS_PATH, mintedDir, '--json'], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(json.status).toBe(0)
    const parsed = JSON.parse(json.stdout)
    expect(parsed.invalidation.state).toBe('active')
    expect(parsed.invalidated_runs).toHaveLength(2)
  })

  it('flags the shown run as invalidated in the banner and --json invalidation and stays read-only', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'ss-inv-flag-'))
    const featureRoot = join(tmp, 'BCIN-S4')
    const runDir = join(featureRoot, 'runs', MINTED)
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(makeTask({
      run_id: 'BCIN-S4', status: 'invalidated', invalidated_at: '2026-09-16T10:00:00.000Z',
    })))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      ...defaultRun('BCIN-S4'),
      finalized_at: '2026-09-16T09:00:00.000Z',
      invalidated: {
        at: '2026-09-16T10:00:00.000Z', reason: 'revised', sha256: 'ab', reason_file: 'reason.md',
      },
    }))
    writeFileSync(join(runDir, 'INVALIDATED.md'), '# Run invalidated\n')
    const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toMatch(/Invalidated: yes — marker/)
    expect(result.stdout).toMatch(/Invalidated runs:/)
    expect(result.stdout).toMatch(new RegExp(`${MINTED}\\s+invalidated\\s+marker`))
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(false)
    const json = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(json.status).toBe(0)
    const parsed = JSON.parse(json.stdout)
    expect(parsed.invalidation).toMatchObject({ state: 'invalidated', source: 'marker' })
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(false)
  })
})

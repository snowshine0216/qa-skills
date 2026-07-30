// Task 6 — surface per-check statuses in showStatus.mjs's --json output.
// buildStatusJson stays pure (I/O — reading each scenario's result.json — lives in main()).
//
// The CLI spawns below are bounded by the MEASURED node class in
// test-support/childTimeouts.mjs, never by a number typed here. They previously carried a
// hand-picked 10000, which is below that class's own worst observation (9512ms) — measured
// at the load this file was reported flaky at, 10473ms was the p90, so more than a tenth of
// perfectly healthy children were being killed and read as `expected null to be +0`.
// A bound guessed in a test file is invisible to both spawn gates: they check that a bound
// EXISTS, not that it matches the class. Import the constant.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { buildStatusJson, buildScenarioTotals, formatScenarioTable } from '../lib/run-context/showStatus.mjs'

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

// Task 8 (fix A3 part 3): buildStatusJson's checks[] field is a raw passthrough of
// checkResultsById[s.id] (whatever check_results.mjs's deriveCheckResults produced) — it
// never reformats or filters by field shape, so an acceptance-shaped check_result
// (check_kind/action/expected, no dimension/value) surfaces readably through --json
// exactly like an iteration-shaped one, with no code change to showStatus.mjs itself.
const ACCEPTANCE_CHECK_RESULTS = [
  { check_id: 'acc-click-run', check_kind: 'acceptance', status: 'pass', action: 'Click Run', expected: 'The dossier renders the filtered grid', coverage_depth: 'master' },
  { check_id: 'iter-date', check_kind: 'iteration', status: 'pending', dimension: 'metric-data-type', value: 'Date', coverage_depth: 'master' },
]

describe('buildStatusJson — acceptance check_results surface readably (Task 8)', () => {
  it('passes an acceptance-shaped check_result through checks[] verbatim — check_kind, action, expected all present', () => {
    const result = buildStatusJson(makeTask(), makeRun(), {}, { 'scenario-01--Library-Report--authoring': ACCEPTANCE_CHECK_RESULTS })
    const s1 = result.scenarios.find((s) => s.id === 'scenario-01--Library-Report--authoring')
    expect(s1.checks).toEqual(ACCEPTANCE_CHECK_RESULTS)
    const acc = s1.checks.find((c) => c.check_id === 'acc-click-run')
    expect(acc.check_kind).toBe('acceptance')
    expect(acc.action).toBe('Click Run')
    expect(acc.expected).toBe('The dossier renders the filtered grid')
  })
})

// Fix A1 (Task 2): showStatus's plain-text totals must count manifest browser units for
// a v2 run, not raw task.scenarios.length — a truncated/stale projection must never
// undercount, and the drift itself must be surfaced (not silently absorbed).
describe('buildScenarioTotals', () => {
  it('v1 (manifest null): returns exact raw counts, unchanged from before this fix', () => {
    const taskScenarios = [
      { id: 's1', status: 'pass' }, { id: 's2', status: 'fail' }, { id: 's3', status: 'degraded' },
    ]
    const totals = buildScenarioTotals({ manifest: null, taskScenarios })
    expect(totals).toEqual({ total: 3, pass: 1, fail: 1, degraded: 1, missing: [], extra: [] })
  })

  it('v1: defaults to empty counts when taskScenarios is omitted', () => {
    expect(buildScenarioTotals({ manifest: null })).toEqual({ total: 0, pass: 0, fail: 0, degraded: 0, missing: [], extra: [] })
  })

  const MANIFEST = {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
    execution_units: [
      { id: 'unit-A', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: 'unit-B', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
    ],
  }

  it('v2: total counts manifest browser units, not the truncated taskScenarios length', () => {
    const totals = buildScenarioTotals({ manifest: MANIFEST, taskScenarios: [{ id: 'unit-A', status: 'pass' }] })
    expect(totals.total).toBe(2)
    expect(totals.pass).toBe(1)
    expect(totals.missing).toEqual(['unit-B'])
    expect(totals.extra).toEqual([])
  })

  it('v2: reports an extra id (not owned by the manifest) as a diagnostic, excluded from total', () => {
    const totals = buildScenarioTotals({
      manifest: MANIFEST,
      taskScenarios: [
        { id: 'unit-A', status: 'pass' }, { id: 'unit-B', status: 'fail' }, { id: 'ghost', status: 'pass' },
      ],
    })
    expect(totals.total).toBe(2)
    expect(totals.extra).toEqual(['ghost'])
    expect(totals.missing).toEqual([])
  })

  it('v2: no drift — missing and extra are both empty when the projection exactly matches', () => {
    const totals = buildScenarioTotals({
      manifest: MANIFEST,
      taskScenarios: [{ id: 'unit-A', status: 'pass' }, { id: 'unit-B', status: 'fail' }],
    })
    expect(totals.missing).toEqual([])
    expect(totals.extra).toEqual([])
    expect(totals.total).toBe(2)
    expect(totals.pass).toBe(1)
    expect(totals.fail).toBe(1)
  })
})

// Spec gap (review follow-up, Task 2): buildStatusJson and formatScenarioTable still
// read raw task.scenarios directly — only buildScenarioTotals (above) was fixed to
// materialize against the manifest. For a v2 run, a manifest browser unit missing from
// task.scenarios must appear as a REAL ROW (formatScenarioTable) / REAL ENTRY
// (buildStatusJson's scenarios[] array) with status 'pending', not merely be reported as
// a diagnostic count.
const DRIFT_MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
  execution_units: [
    { id: 'unit-A', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
    { id: 'unit-B', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
  ],
}

describe('formatScenarioTable — manifest-materialized rows (review follow-up, Task 2)', () => {
  it('v1 (no manifest arg): renders exactly task.scenarios, unchanged from before this fix', () => {
    const task = { scenarios: [{ id: 'unit-A', title: 'Metric formatting', status: 'pass', steps_pass: 1 }] }
    const output = formatScenarioTable(task, {})
    expect(output).toContain('unit-A')
    expect(output).not.toContain('unit-B')
  })

  it('v2 (manifest passed): a browser unit missing from task.scenarios appears as its own pending row', () => {
    const task = { scenarios: [{ id: 'unit-A', title: 'Metric formatting', status: 'pass', steps_pass: 1 }] }
    const output = formatScenarioTable(task, {}, DRIFT_MANIFEST)
    expect(output).toContain('unit-A')
    expect(output).toContain('unit-B')
    // The missing unit's row must show status pending, not merely be name-dropped.
    const unitBRow = output.split('\n').find((line) => line.includes('unit-B'))
    expect(unitBRow).toMatch(/pending/)
  })
})

describe('buildStatusJson — manifest-materialized scenarios[] (review follow-up, Task 2)', () => {
  it('v1 (no manifest arg): scenarios[] is exactly task.scenarios, unchanged from before this fix', () => {
    const task = { run_id: 'R', status: 'in_progress', scenarios: [{ id: 'unit-A', title: 'Metric formatting', status: 'pass' }] }
    const result = buildStatusJson(task, {}, {})
    expect(result.scenarios.map((s) => s.id)).toEqual(['unit-A'])
  })

  it('v2 (manifest passed): scenarios[] includes a manifest browser unit missing from task.scenarios, seeded pending', () => {
    const task = { run_id: 'R', status: 'in_progress', scenarios: [{ id: 'unit-A', title: 'Metric formatting', status: 'pass' }] }
    const result = buildStatusJson(task, {}, {}, {}, null, DRIFT_MANIFEST)
    expect(result.scenarios.map((s) => s.id)).toEqual(['unit-A', 'unit-B'])
    const unitB = result.scenarios.find((s) => s.id === 'unit-B')
    expect(unitB.status).toBe('pending')
  })

  it('v2: total scenarios[] length equals the manifest browser-unit count, not the truncated task.scenarios length', () => {
    const task = { run_id: 'R', status: 'in_progress', scenarios: [{ id: 'unit-A', title: 'Metric formatting', status: 'pass' }] }
    const result = buildStatusJson(task, {}, {}, {}, null, DRIFT_MANIFEST)
    expect(result.scenarios).toHaveLength(2)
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

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      const s1 = parsed.scenarios.find((s) => s.id === unitId)
      expect(s1.checks).toEqual(CHECK_RESULTS)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  }, 45000)

  it('a v1 scenario (no result.json check_results) reports an empty checks[] array, not a crash', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-checks-v1-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(makeTask()))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(makeRun()))

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      const s1 = parsed.scenarios.find((s) => s.id === 'scenario-01--Library-Report--authoring')
      expect(s1.checks).toEqual([])
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  }, 45000)
})

// Fix A1 (Task 2): the plain-text CLI path, with reconcile-from-disk deliberately unable
// to run (an OBJECTS_LAYOUT_AMBIGUOUS legacy+canonical objects-store collision — a
// non-LEGACY_LAYOUT error showStatus already swallows as non-fatal per its own
// try/catch), so task.json stays exactly as truncated as written — proving showStatus's
// OWN totals computation (not just reconcileFromDisk's upstream fix) corrects the count.
describe('showStatus CLI — manifest-driven totals when reconcile could not run (fix A1, Task 2)', () => {
  const UNIT_A = 'unit-A'
  const UNIT_B = 'unit-B'
  const V2_MANIFEST = {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
    execution_units: [
      { id: UNIT_A, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: UNIT_B, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
    ],
    checks: [],
    dependencies: [],
  }

  it('Scenarios: total reflects the manifest\'s 2 browser units, and the missing one is surfaced as a diagnostic line', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-a1-'))
    try {
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(V2_MANIFEST))
      // Ambiguous objects layout — forces reconcileFromDisk to throw a NON-LEGACY_LAYOUT
      // error, which showStatus's own try/catch swallows as non-fatal, leaving task.json
      // untouched (i.e. still truncated) by the time main() reads it.
      writeFileSync(join(runDir, 'objects_to_create.json'), '{}')
      mkdirSync(join(runDir, 'objects_to_create'), { recursive: true })

      const task = { ...defaultTask('SHOW-STATUS-A1', '/plan.md', null, {}), scenarios: [{ id: UNIT_A, title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 2 }] }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('SHOW-STATUS-A1')))

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const stdout = result.stdout.toString()
      expect(stdout).toMatch(/Scenarios:\s*2\s*total/)
      expect(stdout).toContain(UNIT_B)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  }, 45000)

  // Spec gap (review follow-up, Task 2): the missing unit must appear as a REAL table
  // row (with a pending status column), not merely be named in the diagnostic drift
  // line above.
  it('the missing unit appears as its own pending row in the Scenarios: table (not just the diagnostic line)', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-a1-table-'))
    try {
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(V2_MANIFEST))
      writeFileSync(join(runDir, 'objects_to_create.json'), '{}')
      mkdirSync(join(runDir, 'objects_to_create'), { recursive: true })

      const task = { ...defaultTask('SHOW-STATUS-A1-TABLE', '/plan.md', null, {}), scenarios: [{ id: UNIT_A, title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 2 }] }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('SHOW-STATUS-A1-TABLE')))

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const stdout = result.stdout.toString()
      // The diagnostic drift line ALSO names unit-B, so scope to the actual table row —
      // identified by formatScenarioTable's own "wiki:" column marker — not the drift line.
      const unitBRow = stdout.split('\n').find((line) => line.includes(UNIT_B) && line.includes('wiki:'))
      expect(unitBRow).toBeDefined()
      expect(unitBRow).toMatch(/pending/)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  }, 45000)

  // Spec gap (review follow-up, Task 2): --json's scenarios[] array (buildStatusJson)
  // must ALSO include the missing unit, seeded pending — not just the plain-text totals.
  it('--json scenarios[] includes the missing unit, seeded pending, and its length equals the manifest browser-unit count', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'show-status-a1-json-'))
    try {
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(V2_MANIFEST))
      writeFileSync(join(runDir, 'objects_to_create.json'), '{}')
      mkdirSync(join(runDir, 'objects_to_create'), { recursive: true })

      const task = { ...defaultTask('SHOW-STATUS-A1-JSON', '/plan.md', null, {}), scenarios: [{ id: UNIT_A, title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 2 }] }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('SHOW-STATUS-A1-JSON')))

      const result = spawnResilient(NODE, [SHOW_STATUS_PATH, runDir, '--json'], { env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout.toString())
      expect(parsed.scenarios).toHaveLength(2)
      const unitB = parsed.scenarios.find((s) => s.id === UNIT_B)
      expect(unitB).toBeDefined()
      expect(unitB.status).toBe('pending')
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  }, 45000)
})

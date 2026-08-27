import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function setupReadyForFinalReport(runDir, runId = 'FR-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  t.scenarios = [
    { id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_total: 2, steps_pass: 2 },
    { id: 'scenario-02', title: 'B', priority: 'P2', status: 'fail', steps_total: 3, steps_pass: 1 },
  ]
  for (const k of Object.keys(t.stages)) t.stages[k].status = 'completed'
  t.stages.final_report.status = 'pending'
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  const run = { ...defaultRun(runId), strategy_test_run_dir: '/runs/strategy/test-1' }
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'lessons_learned.md'), '# lessons')
  // Per-unit rework: results live under scenarios/<id>/result.json.
  mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
    JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 2, steps_pass: 2 }))
  mkdirSync(join(runDir, 'scenarios', 'scenario-02'), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', 'scenario-02', 'result.json'),
    JSON.stringify({ scenario_id: 'scenario-02', status: 'fail', steps_total: 3, steps_pass: 1 }))
}

describe('runStage — final_report', () => {
  it('emits SPAWN_MANIFEST when stage pending', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-emit-'))
    try {
      setupReadyForFinalReport(runDir)
      const r = spawnResilient(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
      expect(existsSync(join(runDir, 'spawn_manifest_final_report.json'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('on resume, marks completed when final_report.md exists', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-resume-'))
    try {
      setupReadyForFinalReport(runDir)
      // Pre-mark in_progress + drop the final_report.md (simulating subagent completion)
      const t = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      t.stages.final_report.status = 'in_progress'
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
      writeFileSync(join(runDir, 'final_report.md'), '# QA Run Report — FR-1\n\n## Summary\n- Total: 2')

      const r = spawnResilient(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      expect(r.status).toBe(0)
      const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(saved.stages.final_report.status).toBe('completed')
      expect(saved.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('runStage — final_report — D3 total + status coercion', () => {
  function readFinalReportPrompt(runDir) {
    const manifestPath = join(runDir, 'spawn_manifest_final_report.json')
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    return manifest.requests[0]?.dispatch?.args?.task ?? ''
  }

  // D3: a scenario that never produced a result.json must appear in Total as blocked.
  it('counts a planned scenario with no result.json in Total as blocked (never vanishes)', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-d3-noresult-'))
    try {
      setupReadyForFinalReport(runDir)
      // Add a THIRD planned scenario to task.json with NO result.json on disk
      // (executor crash / MAX_SPAWN_ATTEMPTS exhausted / stranded dependent).
      const t = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      t.scenarios.push({ id: 'scenario-03', title: 'C', priority: 'P3', status: 'pending', steps_total: 4, steps_pass: 0 })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))

      spawnResilient(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      const prompt = readFinalReportPrompt(runDir)
      // Total must be 3 (2 with result + 1 missing), not 2.
      expect(prompt).toMatch(/Total:\s*3/)
      // Pass 1 (scenario-01), Fail 1 (scenario-02), Blocked 1 (scenario-03 missing result).
      expect(prompt).toMatch(/Pass:\s*1/)
      expect(prompt).toMatch(/Fail:\s*1/)
      expect(prompt).toMatch(/Blocked:\s*1/)
      // The missing scenario is surfaced with an explicit reason.
      expect(prompt).toContain('scenario-03')
      expect(prompt.toLowerCase()).toContain('no result.json')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // D3: an off-enum result.status must count as blocked, not pass.
  it('coerces an off-enum result.status to blocked (not pass) in the summary counts', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-d3-offenum-'))
    try {
      setupReadyForFinalReport(runDir)
      // Overwrite scenario-02 result with an off-enum status.
      writeFileSync(join(runDir, 'scenarios', 'scenario-02', 'result.json'),
        JSON.stringify({ scenario_id: 'scenario-02', status: 'error', steps_total: 3, steps_pass: 1 }))
      spawnResilient(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      const prompt = readFinalReportPrompt(runDir)
      // scenario-01 pass, scenario-02 off-enum → blocked. Fail must be 0, Blocked 1.
      expect(prompt).toMatch(/Total:\s*2/)
      expect(prompt).toMatch(/Pass:\s*1/)
      expect(prompt).toMatch(/Fail:\s*0/)
      expect(prompt).toMatch(/Blocked:\s*1/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('runStage — final_report — D4-a aggregator', () => {
  
  it('writes derived run_usage.json with source subagent_aggregate before dispatching the summarizer', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-aggr-'))
    try {
      setupReadyForFinalReport(runDir)
      // Seed run_usage.json with the zero shape
      writeFileSync(join(runDir, 'run_usage.json'), JSON.stringify({
        requested: true, captured_keys: [], missing_keys: [],
        coverage_status: 'not_reported', breakdown_status: 'not_reported',
        totals: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported' },
      }))
      // Drop a spawn manifest + output file with ## Usage block
      writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
        requests: [{ openclaw: { args: { output_file: join(runDir, 'agent_a.md'), label: 'agent-a' } } }],
      }))
      writeFileSync(join(runDir, 'agent_a.md'),
        '## Usage\n<usage>\ntotal_tokens: 1234\ntool_uses: 7\nduration_ms: 9000\n</usage>\n')

      spawnResilient(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })

      const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
      expect(usage.source).toBe('subagent_aggregate')
      // Backfill adds estimated tokens for scenario-01 + scenario-02 (result.json on disk, no usage.json).
      // 1234 (agent-a markdown) + 19 (s-01 backfill) + 19 (s-02 backfill) = 1272.
      expect(usage.totals.total_tokens).toBe(1272)
      expect(usage.captured_keys).toContain('agent-a')
      expect(usage.captured_keys).toContain('scenario:scenario-01')
      expect(usage.captured_keys).toContain('scenario:scenario-02')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('skips aggregation when QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE=1', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-aggr-skip-'))
    try {
      setupReadyForFinalReport(runDir)
      writeFileSync(join(runDir, 'run_usage.json'), JSON.stringify({
        requested: true, captured_keys: [], missing_keys: [],
        coverage_status: 'not_reported', breakdown_status: 'not_reported',
        totals: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported' },
      }))
      writeFileSync(join(runDir, 'spawn_manifest_objects.json'), JSON.stringify({
        requests: [{ openclaw: { args: { output_file: join(runDir, 'agent_a.md'), label: 'agent-a' } } }],
      }))
      writeFileSync(join(runDir, 'agent_a.md'),
        '## Usage\n<usage>\ntotal_tokens: 1234\ntool_uses: 7\nduration_ms: 9000\n</usage>\n')

      spawnResilient(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1', QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE: '1' },
        encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      const usage = JSON.parse(readFileSync(join(runDir, 'run_usage.json'), 'utf8'))
      expect(usage.totals.total_tokens).toBe(0)
      expect(usage.source).toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('runStage — final_report — manifest-driven denominators (fix A1, Task 2)', () => {
  function readFinalReportPrompt(runDir) {
    const manifestPath = join(runDir, 'spawn_manifest_final_report.json')
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    return manifest.requests[0]?.dispatch?.args?.task ?? ''
  }

  const V2_MANIFEST = {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
    execution_units: [
      { id: 'unit-A', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: 'unit-B', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
      { id: 'unit-C', source_scenario_id: 'scenario-01', surface: 'BIWeb-Dashboard', mode: 'authoring', kind: 'browser', coverage_depth: 'secondary' },
    ],
    checks: [],
    dependencies: [],
  }

  // task.json's projection was truncated to 2 of the manifest's 3 browser units —
  // unit-C has NO task.json scenario entry and NO result.json (as if it silently
  // dropped out of the projection some time before final_report ran). Before this
  // fix, `plannedScenarios = task.scenarios || []` would total 2 and unit-C would
  // never appear in the report at all — the exact 244-vs-190-style undercount fix A1
  // closes. After the fix, totals must derive from the manifest's browser-unit count.
  it('totals derive from the manifest browser-unit count, not the truncated task.scenarios length', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-a1-truncated-'))
    try {
      setupReadyForFinalReport(runDir, 'FR-A1')
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(V2_MANIFEST))
      const t = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      t.scenarios = [
        { id: 'unit-A', title: 'Metric formatting', priority: 'P1', status: 'pass', steps_total: 2, steps_pass: 2 },
        { id: 'unit-B', title: 'Metric formatting', priority: 'P1', status: 'fail', steps_total: 3, steps_pass: 1 },
        // unit-C intentionally absent — the projection drift this fix must survive.
      ]
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
      rmSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true, force: true })
      rmSync(join(runDir, 'scenarios', 'scenario-02'), { recursive: true, force: true })
      mkdirSync(join(runDir, 'scenarios', 'unit-A'), { recursive: true })
      writeFileSync(join(runDir, 'scenarios', 'unit-A', 'result.json'),
        JSON.stringify({ scenario_id: 'unit-A', status: 'pass', steps_total: 2, steps_pass: 2 }))
      mkdirSync(join(runDir, 'scenarios', 'unit-B'), { recursive: true })
      writeFileSync(join(runDir, 'scenarios', 'unit-B', 'result.json'),
        JSON.stringify({ scenario_id: 'unit-B', status: 'fail', steps_total: 3, steps_pass: 1 }))

      const r = spawnResilient(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-A1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      expect(r.status).toBe(0)
      const prompt = readFinalReportPrompt(runDir)
      // Manifest owns 3 browser units — Total must be 3, not 2.
      expect(prompt).toMatch(/Total:\s*3/)
      expect(prompt).toMatch(/Pass:\s*1/)
      expect(prompt).toMatch(/Fail:\s*1/)
      expect(prompt).toMatch(/Blocked:\s*1/)
      // unit-C is synthesized as blocked with an explicit reason, never silently dropped.
      expect(prompt).toContain('unit-C')
      expect(prompt.toLowerCase()).toContain('no result.json')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('runStageFinalReport — 3A findings table', () => {
  it('includes Findings captured section in prompt when meta files have findings_captured', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-findings-'))
    try {
      setupReadyForFinalReport(runDir)
      // Per-unit rework: meta lives under scenarios/<id>/meta.json and objects/<name>/meta.json.
      writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'meta.json'),
        JSON.stringify({ scenario_id: 'scenario-01', findings_captured: 3 }))
      const findings = [1, 2, 3].map((index) => ({
        finding_id: `finding-${index}`, unit_id: 'scenario-01', type: 'observation', detail: `finding ${index}`,
      }))
      writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'findings.jsonl'), `${findings.map(JSON.stringify).join('\n')}\n`)
      mkdirSync(join(runDir, 'objects', 'MyDash'), { recursive: true })
      writeFileSync(join(runDir, 'objects', 'MyDash', 'meta.json'),
        JSON.stringify({ object_name: 'MyDash', findings_captured: 0 }))
      const strategyDir = join(runDir, 'strategy-test')
      mkdirSync(strategyDir, { recursive: true })
      writeFileSync(join(strategyDir, 'findings.jsonl'), `${findings.map(JSON.stringify).join('\n')}\n`)
      const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...run, strategy_test_run_dir: strategyDir }))
      const r = spawnResilient(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      const manifestPath = join(runDir, 'spawn_manifest_final_report.json')
      expect(existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      const prompt = manifest.requests[0]?.dispatch?.args?.task ?? ''
      expect(prompt).toContain('Findings captured')
      expect(prompt).toContain('scenario-01')
      expect(prompt).toContain('MyDash')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('states 0 findings captured when no meta files are present', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-nofind-'))
    try {
      setupReadyForFinalReport(runDir)
      spawnResilient(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      const manifestPath = join(runDir, 'spawn_manifest_final_report.json')
      expect(existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      const prompt = manifest.requests[0]?.dispatch?.args?.task ?? ''
      expect(prompt).toContain('Findings captured')
      expect(prompt).toContain('0 findings captured')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

import { describe, expect, it } from 'vitest'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import {
  makeFinalReportRun, readFinalReportPrompt, readRunJson, removeFinalReportRun,
  runFinalReportCli, setupReadyForFinalReport, writeRunJson, writeScenarioResult,
} from './fixtures/finalReportCliFixture.mjs'

describe('runStage — final_report — D3 total + status coercion', () => {
  it('counts a planned scenario with no result.json in Total as blocked (never vanishes)', { timeout: 45000 }, () => {
    const runDir = makeFinalReportRun('fr-d3-noresult-')
    try {
      setupReadyForFinalReport(runDir)
      const task = readRunJson(runDir, 'task.json')
      task.scenarios.push({ id: 'scenario-03', title: 'C', priority: 'P3', status: 'pending', steps_total: 4, steps_pass: 0 })
      writeRunJson(runDir, 'task.json', task)
      runFinalReportCli(runDir)
      const prompt = readFinalReportPrompt(runDir)
      expect(prompt).toMatch(/Total:\s*3/)
      expect(prompt).toMatch(/Pass:\s*1/)
      expect(prompt).toMatch(/Fail:\s*1/)
      expect(prompt).toMatch(/Blocked:\s*1/)
      expect(prompt).toContain('scenario-03')
      expect(prompt.toLowerCase()).toContain('no result.json')
    } finally {
      removeFinalReportRun(runDir)
    }
  })

  it('coerces an off-enum result.status to blocked (not pass) in the summary counts', { timeout: 45000 }, () => {
    const runDir = makeFinalReportRun('fr-d3-offenum-')
    try {
      setupReadyForFinalReport(runDir)
      writeScenarioResult(runDir, 'scenario-02', 'error', 3, 1)
      runFinalReportCli(runDir)
      const prompt = readFinalReportPrompt(runDir)
      expect(prompt).toMatch(/Total:\s*2/)
      expect(prompt).toMatch(/Pass:\s*1/)
      expect(prompt).toMatch(/Fail:\s*0/)
      expect(prompt).toMatch(/Blocked:\s*1/)
    } finally {
      removeFinalReportRun(runDir)
    }
  })
})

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

describe('runStage — final_report — manifest-driven denominators (fix A1, Task 2)', () => {
  it('totals derive from the manifest browser-unit count, not the truncated task.scenarios length', { timeout: 45000 }, () => {
    const runDir = makeFinalReportRun('fr-a1-truncated-')
    try {
      setupReadyForFinalReport(runDir, 'FR-A1')
      writeRunJson(runDir, 'coverage_execution_manifest.json', V2_MANIFEST)
      const task = readRunJson(runDir, 'task.json')
      task.scenarios = [
        { id: 'unit-A', title: 'Metric formatting', priority: 'P1', status: 'pass', steps_total: 2, steps_pass: 2 },
        { id: 'unit-B', title: 'Metric formatting', priority: 'P1', status: 'fail', steps_total: 3, steps_pass: 1 },
      ]
      writeRunJson(runDir, 'task.json', task)
      rmSync(join(runDir, 'scenarios'), { recursive: true, force: true })
      mkdirSync(join(runDir, 'scenarios'), { recursive: true })
      writeScenarioResult(runDir, 'unit-A', 'pass', 2, 2)
      writeScenarioResult(runDir, 'unit-B', 'fail', 3, 1)
      const result = runFinalReportCli(runDir, 'FR-A1')
      expect(result.status).toBe(0)
      const prompt = readFinalReportPrompt(runDir)
      expect(prompt).toMatch(/Total:\s*3/)
      expect(prompt).toMatch(/Pass:\s*1/)
      expect(prompt).toMatch(/Fail:\s*1/)
      expect(prompt).toMatch(/Blocked:\s*1/)
      expect(prompt).toContain('unit-C')
      expect(prompt.toLowerCase()).toContain('no result.json')
    } finally {
      removeFinalReportRun(runDir)
    }
  })
})

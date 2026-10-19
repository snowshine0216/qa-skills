import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { buildV3Manifest } from '../../lib/coverage-contract/executionContractV3.mjs'
import { projectV3Scenarios } from '../../lib/coverage-contract/v3DispatchProjection.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'

export const APP = 'https://synthetic.invalid/MicroStrategyLibrary'
export const json = (path, value) => writeFileSync(path, JSON.stringify(value))
export const environment = () => ({
  library_execution_policy: 'required-five-ai-admin-v1', QA_APP_URL: APP,
  QA_BROWSER_LANES: '5', QA_BROWSER_PARALLEL: 'true',
  QA_LIBRARY_DEFAULT_USER: 'ai-admin-1', QA_LIBRARY_DEFAULT_PASS: 'synthetic-default',
  ...Object.fromEntries([1, 2, 3, 4, 5].flatMap((n) => [
    [`QA_LANE_${n}_USER`, `ai-admin-${n}`], [`QA_LANE_${n}_PASS`, 'synthetic-only'],
  ])),
})

function v3Manifest(requiredCapabilities, campaignCount) {
  return buildV3Manifest({
    execution_contract_schema_version: 1, browser_coverage_contract_version: 3,
    feature_id: 'LOCK', plan_sha256: 'a'.repeat(64), knowledge_feedback: [], manual_gates: [],
    deferred_coverage: [], id_migrations: [],
    campaigns: Array.from({ length: campaignCount }, (_, index) => ({
      id: `campaign_${String(index + 1).padStart(8, '0')}`, display_id: `CMP-${index + 1}`, priority: 'P0', risk_refs: [],
      fixture: campaignCount === 1 ? 'FX' : `FX-${index + 1}`, fixture_binding: 'bound', setup_ref: null, route: 'browser', status: 'pending',
      scenario_titles: ['Scenario 1'], required_initial_state: [], state_mutations: [],
      required_user_capabilities: requiredCapabilities,
      reset_strategy: { kind: 'none', evidence_ref: null }, idempotent: true,
      depends_on: [], must_run_in_order: false,
      master: { surface: 'Library-Report', mode: 'view', selection_reason: 'fixture', rejected_coordinates: [] },
      canaries: [], checks: [{ id: `check_${String(index + 1).padStart(8, '0')}`, display_id: `CHK-${index + 1}`, action_kind: 'ui',
        oracle_kind: 'state', action: 'Open the report', oracle: 'It renders', values: [] }],
    })),
  })
}

export function executionFixture(route, { requiredCapabilities = [], campaignCount = 1 } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'ae-'))
  mkdirSync(join(runDir, 'context'))
  const env = environment()
  json(join(runDir, 'context', 'environment.json'), env)
  const manifest = route === 'classic' ? null : v3Manifest(requiredCapabilities, campaignCount)
  if (manifest) json(join(runDir, 'coverage_execution_manifest.json'), manifest)
  const task = { ...defaultTask('LOCK', '', null, {}), scenarios: manifest
    ? projectV3Scenarios(manifest)
    : [{ id: 'scenario-01', title: 'Scenario 1', status: 'pending', priority: 'P0',
      steps: [{ action: 'Open the report', expected: 'It renders' }], depends_on: [] }] }
  const run = { ...defaultRun('LOCK'), capture: { c3Enabled: false },
    strategy_test_run_dir: seedStrategyTestRun(join(runDir, 'strategy')) }
  const state = { task, run, taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json') }
  json(state.taskPath, task)
  json(state.runPath, run)
  return { runDir, state, manifest, env }
}

export const successfulBrowser = async (args) => ({ code: 0, stderr: '', stdout: args.includes('eval')
  ? args.at(-1).includes('querySelector') ? 'true' : JSON.stringify(`${APP}/#/home`) : '' })

export function pausedBrowser(browser) {
  let enter, release
  const entered = new Promise((resolve) => { enter = resolve })
  const paused = new Promise((resolve) => { release = resolve })
  browser.mockImplementationOnce(async (args) => {
    enter()
    await paused
    return successfulBrowser(args)
  })
  return { entered, release }
}

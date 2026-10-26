import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { captureOrchestratorDispositions } from '../../lib/execution-findings/orchestratorDispositions.mjs'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { executionFixture, json, successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
const roots = []
afterEach(() => { roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })); vi.unstubAllEnvs() })
function fixture(version) {
  const value = executionFixture('classic')
  roots.push(value.runDir)
  const scenarios = [{ id: 'prepare-sales', title: 'Create Revenue Overview', status: 'fail', steps: [{ action: 'Click Create Report.' }], depends_on: [] },
    ...Array.from({ length: 5 }, (_, index) => ({ id: `save-${index}`, title: `Save Revenue Overview Copy ${index}`,
      status: 'pending', depends_on: version === 1 ? ['prepare-sales'] : 'Create Revenue Overview must pass.',
      steps: [{ action: 'Open Shared Reports > Sales > Revenue Overview.' }, { action: `Enter Revenue Overview Copy ${index} in Name.` }] })),
    ...['skipped', 'deferred', 'manual_only', 'unsupported'].map((status) => ({ id: status,
      title: `Review Revenue Overview ${status}`, status, reason: `This case requires an authorized ${status} review.`,
      steps: [{ action: 'Open Shared Reports > Sales > Revenue Overview.' }], depends_on: [] }))]
  value.state.task = { ...value.state.task, scenarios }
  json(value.state.taskPath, value.state.task)
  if (version === 2) json(join(value.runDir, 'coverage_execution_manifest.json'), {
    coverage_contract_version: 2, source_scenarios: scenarios.map(({ id, title }) => ({ id, title })),
    execution_units: scenarios.map(({ id }) => ({ id, source_scenario_id: id, kind: 'browser' })), checks: [],
    dependencies: scenarios.filter((row) => row.id.startsWith('save-')).map(({ id }) => ({ from: 'prepare-sales', to: id, type: 'requires_pass' })) })
  browser.mockReset()
  return value
}

it.each([1, 2])('records scheduler blockers and deliberate exclusions through normal v%s execution before login', async (version) => {
  const value = fixture(version)
  const before = version === 2 ? readFileSync(join(value.runDir, 'coverage_execution_manifest.json'), 'utf8') : null
  await runExecution(value.state, { runDir: value.runDir, sessionOwnerDir: value.runDir })
  const state = readExecutionFindings(value.runDir)
  expect(state.records.filter((row) => row.category === 'blocker')).toHaveLength(5)
  expect(state.records.filter((row) => row.category === 'issue')).toHaveLength(0)
  expect(state.records.filter((row) => row.category === 'excluded_case').map((row) => row.original_disposition).sort())
    .toEqual(['deferred', 'manual_only', 'skipped', 'unsupported'])
  for (const row of state.records) {
    expect(row.context.url).toContain('Unavailable')
    expect(row.context.username).toContain('Unavailable')
    expect(row.steps).toEqual([])
    expect(row.intended_steps).toContain('Open Shared Reports > Sales > Revenue Overview.')
    expect(row.readiness.state).toBe('partial')
  }
  const blocker = state.records.find((row) => row.category === 'blocker')
  expect(blocker.decision_reason).toContain('Create Revenue Overview')
  expect(blocker.next_action).toContain('Create Revenue Overview')
  expect(browser).not.toHaveBeenCalled()
  expect(existsSync(join(value.runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
  if (version === 2) expect(readFileSync(join(value.runDir, 'coverage_execution_manifest.json'), 'utf8')).toBe(before)
})

it('records frozen scope exclusions but does not call pending unselected lane candidates exclusions', async () => {
  const value = fixture(1)
  await runExecution(value.state, { runDir: value.runDir, sessionOwnerDir: value.runDir, scenarioFilter: 'save-0' })
  const state = readExecutionFindings(value.runDir)
  expect(state.records.find((row) => row.context.unit_id === 'save-0').category).toBe('blocker')
  expect(state.records.find((row) => row.context.unit_id === 'save-1')).toMatchObject({ category: 'excluded_case', original_disposition: 'out_of_scope' })
  expect(state.records.find((row) => row.context.unit_id === 'save-1').decision_reason).toContain('Save Revenue Overview Copy 0')
  expect(state.records.find((row) => row.context.unit_id === 'manual_only').original_disposition).toBe('manual_only')
  expect(browser).not.toHaveBeenCalled()
})

it.each([1, 2])('captures scope exclusions before browser effects on a fresh progress-backed normal v%s dispatch', async (version) => {
  const value = executionFixture('classic')
  roots.push(value.runDir)
  for (const [key, setting] of Object.entries(value.env)) vi.stubEnv(key, setting)
  vi.stubEnv('QA_SKILLS_MAIN_ROOT', value.runDir)
  const ids = version === 1 ? ['scenario-01', 'scenario-02']
    : ['scenario-01--Library-Report--view', 'scenario-02--Library-Report--view']
  value.state.task = { ...value.state.task, scenarios: [] }
  json(value.state.taskPath, value.state.task)
  if (version === 1) {
    writeFileSync(join(value.runDir, 'test_progress.md'), `# Test Progress\n\n## Scenarios\n\n${ids.map((id, index) =>
      `### ${id} — Open Revenue Overview ${index}\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] Open Shared Reports > Sales > Revenue Overview.\n\n**Expected:** Revenue Overview opens.\n`).join('\n')}`)
  } else {
    json(join(value.runDir, 'coverage_execution_manifest.json'), { coverage_contract_version: 2,
      source_scenarios: ids.map((id, index) => ({ id: `scenario-0${index + 1}`, title: `Open Revenue Overview ${index}`, priority: 'P1' })),
      execution_units: ids.map((id, index) => ({ id, source_scenario_id: `scenario-0${index + 1}`, kind: 'browser',
        surface: 'Library-Report', mode: 'view', coverage_depth: 'master' })), checks: [], dependencies: [] })
    await initializeProgressStore(value.runDir, {})
  }
  browser.mockReset().mockImplementation(async (args) => {
    const beforeLogin = readExecutionFindings(value.runDir)
    expect(beforeLogin.records.some((row) => row.category === 'excluded_case' && row.context.unit_id === ids[1])).toBe(true)
    return successfulBrowser(args)
  })
  const outcome = await runExecution(value.state, { runDir: value.runDir, sessionOwnerDir: value.runDir,
    scenarioFilter: ids[0] }).catch((error) => error)
  expect(outcome.message).toBe('spawn')
  expect(browser).toHaveBeenCalled()
  const records = readExecutionFindings(value.runDir).records
  expect(records.filter((row) => row.category === 'excluded_case')).toHaveLength(1)
  expect(records.some((row) => row.context.unit_id === ids[0])).toBe(false)
})

it('shows bounded capture failure for an excluded case while safe unrelated work remains dispatchable', async () => {
  const value = executionFixture('classic')
  roots.push(value.runDir)
  for (const [key, setting] of Object.entries(value.env)) vi.stubEnv(key, setting)
  vi.stubEnv('QA_SKILLS_MAIN_ROOT', value.runDir)
  value.state.task = { ...value.state.task, scenarios: [value.state.task.scenarios[0], {
    id: 'manual-review', title: 'Review Revenue Overview with a screen reader', status: 'manual_only',
    reason: 'An authorized screen-reader operator is required.', steps: [{ action: 'Open Revenue Overview.' }], depends_on: [] }] }
  json(value.state.taskPath, value.state.task)
  writeFileSync(join(value.runDir, 'execution-findings'), 'not a writable directory')
  browser.mockReset().mockImplementation(successfulBrowser)
  const outcome = await runExecution(value.state, { runDir: value.runDir, sessionOwnerDir: value.runDir }).catch((error) => error)
  expect(outcome.message).toBe('spawn')
  const failed = readExecutionFindings(value.runDir).failures
  expect(failed).toHaveLength(1)
  expect(failed[0]).toMatchObject({ unit_id: 'manual-review', attempts: 3, paused: true })
  const dispatched = JSON.parse(readFileSync(join(value.runDir, 'spawn_manifest_exec_batch.json'), 'utf8'))
  expect(dispatched.requests).toHaveLength(1)
  expect(dispatched.requests[0].dispatch.args.task).toContain('Scenario 1')
})

it('retains the authored skipped reason from progress even when task rebuilding drops the skipped case', async () => {
  const value = executionFixture('classic')
  roots.push(value.runDir)
  value.state.task = { ...value.state.task, scenarios: [] }
  json(value.state.taskPath, value.state.task)
  writeFileSync(join(value.runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Review Revenue Overview with a screen reader\n**Status:** ⏭️ Skipped — authorized screen-reader operator unavailable for this run.\n\n**Steps:**\n1. [ ] Open Shared Reports > Sales > Revenue Overview.\n\n**Expected:** Revenue Overview is accessible.\n')
  await runExecution(value.state, { runDir: value.runDir, sessionOwnerDir: value.runDir })
  const record = readExecutionFindings(value.runDir).records[0]
  expect(record.original_disposition).toBe('skipped')
  expect(record.original_decision_reason).toContain('authorized screen-reader operator unavailable for this run')
})

it.each(['RETRY_EXHAUSTED', 'SETUP_BLOCKED'])('qualifies browser evidence for a resumed normal %s blocker', async (code) => {
  const value = fixture(1)
  const scenario = { id: 'save-report', title: 'Save Revenue Overview', status: 'pending',
    setup_steps: [{ action: 'Open Revenue Overview.', done: true }],
    steps: [{ action: 'Click Save.', done: true }, { action: 'Close Revenue Overview.', done: false }] }
  await captureOrchestratorDispositions({ runDir: value.runDir,
    task: { run_id: value.state.task.run_id, scenarios: [scenario] }, scenarios: [scenario],
    blocked: new Map([[scenario.id, { code, detail: { attempts: 2, cap: 2 } }]]) })
  const record = readExecutionFindings(value.runDir).records[0]
  const text = readFileSync(join(value.runDir, record.record_path), 'utf8')
  expect(record.trials).toContain('Unavailable')
  expect(text).toContain('browser trial counts')
  expect(record.current_state).toContain('Unavailable')
  expect(record.steps).toEqual([])
  expect(record.intended_steps).toEqual(['Close Revenue Overview.'])
  expect(record.observation).toContain('Open Revenue Overview.')
  expect(record.observation).toContain('Click Save.')
  expect(record.observation).toContain('progress')
  expect(record.observation).toContain('not browser evidence')
  expect(text).not.toContain('Zero browser attempts')
  expect(text).not.toContain('No browser action has been observed')
  expect(scenario.steps[0].done).toBe(true)
})

it('retains observed recipe facts when scheduling blocks an enriched case again', async () => {
  const value = fixture(1)
  const scenario = { id: 'save-report', title: 'Save Revenue Overview', status: 'pending', steps: [{ action: 'Click Save.' }] }
  const input = { runDir: value.runDir, task: { run_id: value.state.task.run_id, scenarios: [scenario] },
    scenarios: [scenario], blocked: new Map([[scenario.id, { code: 'RETRY_EXHAUSTED', detail: { attempts: 2, cap: 2 } }]]) }
  await captureOrchestratorDispositions(input)
  const first = readExecutionFindings(value.runDir).records[0]
  await captureExecutionFinding({ runDir: value.runDir, finding: { category: 'blocker', record_id: first.record_id,
    observation_id: 'observed-save', context: { unit_id: scenario.id, mode: 'normal' },
    steps: ['Click Save.'], object_names: ['Revenue Overview', 'Shared Reports > Sales'],
    prerequisites: ['Revenue Overview is open in edit mode.'], reset: 'Close without saving.',
    trials: 'Save failed in one observed UI trial.', current_state: 'Revenue Overview has the timeout dialog open.',
    limitations: 'Only Save was tried.', evidence: [] } })
  await captureOrchestratorDispositions({ ...input,
    blocked: new Map([[scenario.id, { code: 'RETRY_EXHAUSTED', detail: { attempts: 3, cap: 3 } }]]) })
  const record = readExecutionFindings(value.runDir).records[0]
  expect(record.steps).toEqual(['Click Save.'])
  expect(record.object_names).toEqual(['Revenue Overview', 'Shared Reports > Sales'])
  expect(record.prerequisites).toEqual(['Revenue Overview is open in edit mode.'])
  expect(record.reset).toBe('Close without saving.')
  expect(record.trials).toBe('Save failed in one observed UI trial.')
  expect(record.current_state).toBe('Revenue Overview has the timeout dialog open.')
  expect(record.limitations).toBe('Only Save was tried.')
  expect(record.history.find((row) => row.observation_id === 'observed-save').steps).toEqual(['Click Save.'])
})

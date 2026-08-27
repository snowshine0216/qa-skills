import { afterEach, describe, expect, it } from 'vitest'
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { buildV3Manifest } from '../../lib/coverage-contract/executionContractV3.mjs'
import { runV3Execution } from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { V3_JOURNAL_FILENAME } from '../../lib/coverage-contract/v3ExecutionRuntime.mjs'
import { deriveLaneSessionName, deriveSessionName } from '../../lib/browser-session/sessionName.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'

const ENV_KEYS = [
  'QA_APP_URL', 'QA_BROWSER_HEADLESS', 'QA_BROWSER_LANES', 'QA_BROWSER_PLAYWRIGHT_CLI_BIN',
  'QA_LANE_1_USER', 'QA_LANE_1_PASS', 'QA_LANE_2_USER', 'QA_LANE_2_PASS',
  'QA_LANE_3_USER', 'QA_LANE_3_PASS', 'QA_LANE_4_USER', 'QA_LANE_4_PASS',
  'QA_LANE_5_USER', 'QA_LANE_5_PASS', 'QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS',
  'QA_LIBRARY_USER3_PASS', 'QA_STRATEGY_TEST_REPO_ROOT',
]
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]))
const roots = []
const RUNSTAGE = resolve(dirname(fileURLToPath(import.meta.url)), '../../lib/pipeline/runStage.mjs')

const campaign = (index) => ({
  id: `campaign_${String(index).padStart(8, '0')}`,
  display_id: `CMP-${index}`,
  priority: 'P0',
  risk_refs: [],
  fixture: 'shared-fixture',
  fixture_binding: 'bound',
  setup_ref: null,
  route: 'browser',
  status: 'pending',
  scenario_titles: [`Scenario ${index}`],
  required_initial_state: [],
  state_mutations: [],
  reset_strategy: { kind: 'none', evidence_ref: null },
  idempotent: true,
  depends_on: [],
  must_run_in_order: false,
  master: {
    surface: 'Library-Report', mode: 'view', selection_reason: 'fixture', rejected_coordinates: [],
  },
  canaries: [],
  checks: [{
    id: `check_${String(index).padStart(8, '0')}`,
    display_id: `CHK-${index}`,
    action_kind: 'ui', oracle_kind: 'state',
    action: `run scenario ${index}`, oracle: 'scenario completes', values: [],
  }],
})

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
}

function fakePlaywrightCli(runDir) {
  const path = join(runDir, 'fake-playwright-cli.mjs')
  writeFileSync(path, `#!/usr/bin/env node
const args = process.argv.slice(2)
if (args.includes('list')) process.stdout.write('')
else if (args.includes('eval')) {
  const expression = args.at(-1)
  process.stdout.write(expression.includes('querySelector') ? 'true' : JSON.stringify(process.env.QA_APP_URL))
}
`)
  chmodSync(path, 0o755)
  return path
}

function statefulFakePlaywrightCli(runDir, openSessions, failureMode = null) {
  const path = join(runDir, 'stateful-fake-playwright-cli.mjs')
  const statePath = join(runDir, 'fake-playwright-state.json')
  const callsPath = join(runDir, 'fake-playwright-calls.jsonl')
  writeFileSync(statePath, JSON.stringify({ openSessions, loginRequired: {}, listCount: 0, failureMode }))
  writeFileSync(path, `#!/usr/bin/env node
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
const args = process.argv.slice(2)
const statePath = ${JSON.stringify(statePath)}
const callsPath = ${JSON.stringify(callsPath)}
const state = JSON.parse(readFileSync(statePath, 'utf8'))
const session = args.find((arg) => arg.startsWith('-s='))?.slice(3)
appendFileSync(callsPath, JSON.stringify(args) + '\\n')
if (args.includes('list')) {
  if (state.failureMode === 'list-failed' && state.listCount > 0) process.exitCode = 1
  else process.stdout.write('### Browsers\\n' + state.openSessions.map((name) => '- ' + name + ':\\n  - status: open\\n').join(''))
  state.listCount += 1
} else if (args.includes('close')) {
  if (state.failureMode === 'close-failed') process.exitCode = 1
  else state.openSessions = state.openSessions.filter((name) => name !== session)
} else if (args.includes('open')) {
  if (!state.openSessions.includes(session)) state.openSessions.push(session)
  state.loginRequired[session] = state.failureMode !== 'login-missing'
} else if (args.includes('eval')) {
  const expression = args.at(-1)
  if (expression.includes('querySelector')) process.stdout.write(String(state.loginRequired[session] === true))
  else process.stdout.write(JSON.stringify(state.loginRequired[session]
    ? process.env.QA_APP_URL + '/auth/ui/loginPage'
    : process.env.QA_APP_URL + '/#/dashboards'))
} else if (args.includes('fill') && args.includes('--submit')) {
  state.loginRequired[session] = false
}
writeFileSync(statePath, JSON.stringify(state))
`)
  chmodSync(path, 0o755)
  return { path, callsPath }
}

function stateFor(runDir, manifest) {
  const task = {
    ...defaultTask('V3-SLOT-FILL', '', null, {}),
    scenarios: manifest.execution_units.map((unit) => ({
      id: unit.unit_id,
      title: unit.display_id,
      priority: unit.priority,
      status: unit.initial_status,
      testable: true,
      steps: [],
      depends_on: [],
      required_initial_state: [...(unit.required_initial_state ?? [])],
      required_user_capabilities: [...(unit.required_user_capabilities ?? [])],
      v3: {
        campaign_id: unit.campaign_id,
        role: unit.role,
        canary_kind: unit.canary_kind,
        surface: unit.surface,
        mode: unit.mode,
        fixture: unit.fixture,
        check_ids: [...unit.check_ids],
      },
    })),
  }
  const run = {
    ...defaultRun('V3-SLOT-FILL'),
    strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run')),
  }
  const taskPath = join(runDir, 'task.json')
  const runPath = join(runDir, 'run.json')
  writeFileSync(taskPath, JSON.stringify(task))
  writeFileSync(runPath, JSON.stringify(run))
  return { taskPath, runPath, task, run }
}

const inventoryUser = (name, capabilities) => ({
  name, username: name, object_type: 'user', object_id: `${name}-id`, capabilities, source: 'scanned',
})

async function failedTransitionFixture(failureMode) {
  const repoRoot = mkdtempSync(join(tmpdir(), 'v3-transition-failure-'))
  roots.push(repoRoot)
  const runDir = join(repoRoot, 'run')
  mkdirSync(join(runDir, 'context'), { recursive: true })
  const manifest = buildV3Manifest({
    execution_contract_schema_version: 1,
    browser_coverage_contract_version: 3,
    feature_id: 'V3-SLOT-FILL',
    plan_sha256: 'fixture-plan-sha',
    knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
    campaigns: [campaign(1), campaign(2), { ...campaign(3), required_user_capabilities: ['replacement-only'] }],
  })
  const [completedId, activeId, replacementId] = manifest.execution_units.map((unit) => unit.unit_id)
  const reusedSession = deriveLaneSessionName(runDir, 1)
  const activeSession = deriveLaneSessionName(runDir, 2)
  const fakeCli = statefulFakePlaywrightCli(runDir, [reusedSession, activeSession], failureMode)
  Object.assign(process.env, {
    QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
    QA_BROWSER_HEADLESS: 'true', QA_BROWSER_LANES: '2',
    QA_LANE_1_USER: 'u1', QA_LANE_1_PASS: 'old-u1-password',
    QA_LANE_2_USER: 'u2', QA_LANE_2_PASS: 'u2-password',
    QA_LIBRARY_USER3_PASS: 'selected-u3-password',
    QA_BROWSER_PLAYWRIGHT_CLI_BIN: fakeCli.path, QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
  })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    project: 'V3-SLOT-FILL', headless: true,
    envs: { library: { users: { user3: { user: 'u3', pass_env: 'QA_LIBRARY_USER3_PASS' } } } },
  }))
  for (const name of ['u1', 'u2', 'u3']) {
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: inventoryUser(name, ['login', ...(name === 'u3' ? ['replacement-only'] : [])]),
    })
  }
  writeFileSync(join(runDir, V3_JOURNAL_FILENAME), JSON.stringify({
    events: [
      { unit_id: completedId, status: 'passed', reason: null, attempt: 1, evidence: null },
      { unit_id: activeId, status: 'running', reason: null, attempt: 1, evidence: null },
    ], paused: false,
  }))
  const events = [
    { kind: 'scenario_start', id: completedId, scenario_id: completedId },
    { kind: 'scenario_end', id: completedId, scenario_id: completedId },
    { kind: 'scenario_start', id: activeId, scenario_id: activeId },
  ].map((event) => ({ ...event, stage: 'execution', attempt: 1, timestamp: new Date().toISOString() }))
  writeFileSync(join(runDir, 'events.jsonl'), events.map((event) => JSON.stringify(event)).join('\n') + '\n')
  mkdirSync(join(runDir, 'dispatch'), { recursive: true })
  writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([
    { stage: 'execution_v3', unit_kind: 'scenario', unit_id: completedId, generation: 1,
      output_path: join(runDir, 'scenarios', completedId, 'attempts', '1', 'result.json'),
      session: reusedSession, account_username: 'u1', parallel: true },
    { stage: 'execution_v3', unit_kind: 'scenario', unit_id: activeId, generation: 1,
      output_path: join(runDir, 'scenarios', activeId, 'attempts', '1', 'result.json'),
      session: activeSession, account_username: 'u2', parallel: true },
  ]))
  return { runDir, manifest, replacementId }
}

afterEach(() => {
  restoreEnv()
  while (roots.length > 0) rmSync(roots.pop(), { recursive: true, force: true })
})

describe('coverage-contract v3 staggered slot fill', () => {
  it('emits a replacement with fresh staging on the unoccupied authenticated wN session', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'v3-'))
    roots.push(runDir)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const sessionOwnerDir = join(runDir, 'owner')
    mkdirSync(sessionOwnerDir, { recursive: true })
    const manifest = buildV3Manifest({
      execution_contract_schema_version: 1,
      browser_coverage_contract_version: 3,
      feature_id: 'V3-SLOT-FILL',
      plan_sha256: 'fixture-plan-sha',
      knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
      campaigns: [campaign(1), campaign(2), campaign(3)],
    })
    const [activeId, nextId] = manifest.execution_units.map((unit) => unit.unit_id)
    const activeSession = deriveLaneSessionName(runDir, 1)
    const freeSession = deriveLaneSessionName(runDir, 2)
    const dispatchedAt = new Date().toISOString()
    const stagingDir = join(sessionOwnerDir, '.playwright-cli', nextId)
    expect(existsSync(stagingDir)).toBe(false)

    process.env.QA_APP_URL = 'https://app.example/MicroStrategyLibrary'
    process.env.QA_BROWSER_HEADLESS = 'true'
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'lane-1'
    process.env.QA_LANE_1_PASS = 'lane-1-pass'
    process.env.QA_LANE_2_USER = 'lane-2'
    process.env.QA_LANE_2_PASS = 'lane-2-pass'
    process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN = fakePlaywrightCli(runDir)

    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      project: 'V3-SLOT-FILL', headless: true,
    }))
    writeFileSync(join(runDir, V3_JOURNAL_FILENAME), JSON.stringify({
      events: [{ unit_id: activeId, status: 'running', reason: null, attempt: 1, evidence: null }],
      paused: false,
    }))
    writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: activeId, scenario_id: activeId,
      attempt: 1, timestamp: dispatchedAt,
    })}\n`)
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: activeId, generation: 1,
      output_path: join(runDir, 'scenarios', activeId, 'attempts', '1', 'result.json'),
      session: activeSession, account_username: 'lane-1', parallel: true,
      session_owner_dir: sessionOwnerDir,
    }]))

    const clearStagedScreenshots = async () => {
      throw new Error('v3 manifest emission must not clean screenshot staging')
    }
    const error = await runV3Execution(stateFor(runDir, manifest), {
      runDir, sessionOwnerDir, clearStagedScreenshots,
    }, manifest)
      .then(() => null, (caught) => caught)
    if (error?.type !== 'SpawnSignal') throw error
    const emitted = JSON.parse(readFileSync(error.manifestPath, 'utf8'))
    const request = emitted.requests[0]

    expect(emitted.requests.map((entry) => dispatchOf(entry).args.label)).toEqual([`execute-${nextId}`])
    expect(emitted.parallel).toBe(true)
    expect(emitted.lane_sessions).toEqual([freeSession])
    expect(dispatchOf(request).env.QA_BROWSER_PW_SESSION).toBe(freeSession)
    expect(dispatchOf(request).env.QA_BROWSER_PW_SESSION).not.toBe(deriveSessionName(runDir))
    expect(existsSync(stagingDir)).toBe(true)
    expect(dispatchOf(request).env.QA_BROWSER_SCREENSHOT_DIR).toBe(stagingDir)
    expect(dispatchOf(request).args.task).toContain(`cd -- '${sessionOwnerDir}'`)
    expect(JSON.parse(readFileSync(join(runDir, 'lane_auth.json'), 'utf8')).lanes)
      .toEqual([expect.objectContaining({ lane: 2, session: freeSession, status: 'authed' })])
    const ledger = JSON.parse(readFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), 'utf8'))
    expect(ledger).toEqual(expect.arrayContaining([
      expect.objectContaining({ unit_id: activeId, session: activeSession, account_username: 'lane-1' }),
      expect.objectContaining({ unit_id: nextId, session: freeSession, account_username: 'lane-2' }),
    ]))
    expect(JSON.stringify(ledger)).not.toContain('lane-2-pass')
    expect(dispatchOf(request).args.task).toContain(`Yours is \`${freeSession}\``)
  })

  it('refuses a free w1 manifest when inventory only satisfies the active w2 unit', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'v3-inverse-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const manifest = buildV3Manifest({
      execution_contract_schema_version: 1,
      browser_coverage_contract_version: 3,
      feature_id: 'V3-SLOT-FILL',
      plan_sha256: 'fixture-plan-sha',
      knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
      campaigns: [
        { ...campaign(1), required_user_capabilities: ['active-only'] },
        { ...campaign(2), required_user_capabilities: ['replacement-only'] },
        campaign(3),
      ],
    })
    const [activeId] = manifest.execution_units.map((unit) => unit.unit_id)
    const activeSession = deriveLaneSessionName(runDir, 2)
    const dispatchedAt = new Date().toISOString()

    process.env.QA_APP_URL = 'https://tec-l-9.example/MicroStrategyLibrary'
    process.env.QA_BROWSER_HEADLESS = 'true'
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'replacement-user'
    process.env.QA_LANE_1_PASS = 'lane-1-pass'
    process.env.QA_LANE_2_USER = 'active-user'
    process.env.QA_LANE_2_PASS = 'lane-2-pass'
    process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN = fakePlaywrightCli(runDir)
    process.env.QA_STRATEGY_TEST_REPO_ROOT = repoRoot
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      project: 'V3-SLOT-FILL', headless: true,
    }))
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: inventoryUser('active-user', ['login', 'active-only']),
    })
    writeFileSync(join(runDir, V3_JOURNAL_FILENAME), JSON.stringify({
      events: [{ unit_id: activeId, status: 'running', reason: null, attempt: 1, evidence: null }],
      paused: false,
    }))
    writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: activeId, scenario_id: activeId,
      attempt: 1, timestamp: dispatchedAt,
    })}\n`)
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: activeId, generation: 1,
      output_path: join(runDir, 'scenarios', activeId, 'attempts', '1', 'result.json'),
      session: activeSession, account_username: 'active-user', parallel: true,
    }]))

    const error = await runV3Execution(stateFor(runDir, manifest), { runDir }, manifest)
      .then(() => null, (caught) => caught)

    expect({
      message: error?.message,
      signal: error?.type ?? null,
      manifestExists: existsSync(join(runDir, 'spawn_manifest_exec_batch.json')),
      authenticationExists: existsSync(join(runDir, 'lane_auth.json')),
    }).toEqual({
      message: expect.stringMatching(/unavailable authenticated lane/),
      signal: null,
      manifestExists: false,
      authenticationExists: false,
    })
  })

  it('reserves the active w2 account and dispatches a different account on free w1', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'v3-reserved-inverse-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const manifest = buildV3Manifest({
      execution_contract_schema_version: 1,
      browser_coverage_contract_version: 3,
      feature_id: 'V3-SLOT-FILL',
      plan_sha256: 'fixture-plan-sha',
      knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
      campaigns: [
        { ...campaign(1), required_user_capabilities: ['active-only'] },
        { ...campaign(2), required_user_capabilities: ['replacement-only'] },
        campaign(3),
      ],
    })
    const [activeId, nextId] = manifest.execution_units.map((unit) => unit.unit_id)
    const activeSession = deriveLaneSessionName(runDir, 2)
    const freeSession = deriveLaneSessionName(runDir, 1)

    process.env.QA_APP_URL = 'https://tec-l-9.example/MicroStrategyLibrary'
    process.env.QA_BROWSER_HEADLESS = 'true'
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'replacement-user'
    process.env.QA_LANE_1_PASS = 'lane-1-pass'
    process.env.QA_LANE_2_USER = 'active-user'
    process.env.QA_LANE_2_PASS = 'lane-2-pass'
    process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN = fakePlaywrightCli(runDir)
    process.env.QA_STRATEGY_TEST_REPO_ROOT = repoRoot
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      project: 'V3-SLOT-FILL', headless: true,
    }))
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: inventoryUser('active-user', ['login', 'active-only', 'replacement-only']),
    })
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: inventoryUser('replacement-user', ['login', 'replacement-only']),
    })
    writeFileSync(join(runDir, V3_JOURNAL_FILENAME), JSON.stringify({
      events: [{ unit_id: activeId, status: 'running', reason: null, attempt: 1, evidence: null }],
      paused: false,
    }))
    writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: activeId, scenario_id: activeId,
      attempt: 1, timestamp: new Date().toISOString(),
    })}\n`)
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: activeId, generation: 1,
      output_path: join(runDir, 'scenarios', activeId, 'attempts', '1', 'result.json'),
      session: activeSession, account_username: 'active-user', parallel: true,
    }]))

    const error = await runV3Execution(stateFor(runDir, manifest), { runDir }, manifest)
      .then(() => null, (caught) => caught)
    if (error?.type !== 'SpawnSignal') throw error
    const emitted = JSON.parse(readFileSync(error.manifestPath, 'utf8'))
    const request = emitted.requests[0]

    expect(dispatchOf(request).args.label).toBe(`execute-${nextId}`)
    expect(emitted.lane_sessions).toEqual([freeSession])
    expect(dispatchOf(request).env.QA_BROWSER_PW_SESSION).toBe(freeSession)
    expect(dispatchOf(request).args.task).toContain(`Yours is \`${freeSession}\``)
    expect(JSON.parse(readFileSync(join(runDir, 'lane_auth.json'), 'utf8')).lanes).toEqual([
      expect.objectContaining({ lane: 1, session: freeSession, user: 'replacement-user', status: 'authed' }),
    ])
    const ledger = JSON.parse(readFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), 'utf8'))
    expect(ledger).toEqual(expect.arrayContaining([
      expect.objectContaining({ unit_id: activeId, session: activeSession, account_username: 'active-user' }),
      expect.objectContaining({ unit_id: nextId, session: freeSession, account_username: 'replacement-user' }),
    ]))
    const selection = JSON.parse(readFileSync(join(runDir, 'context', 'lane_account_selection.json'), 'utf8'))
    expect(selection.assignments).toEqual([
      expect.objectContaining({ lane: 1, unit_id: nextId, username: 'replacement-user' }),
      expect.objectContaining({ lane: 2, unit_id: activeId, username: 'active-user' }),
    ])
  })

  it('replaces a completed w1 identity only after closing its reused session and logging in the selected account', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'v3-session-transition-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const manifest = buildV3Manifest({
      execution_contract_schema_version: 1,
      browser_coverage_contract_version: 3,
      feature_id: 'V3-SLOT-FILL',
      plan_sha256: 'fixture-plan-sha',
      knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
      campaigns: [campaign(1), campaign(2), { ...campaign(3), required_user_capabilities: ['replacement-only'] }],
    })
    const [completedId, activeId, replacementId] = manifest.execution_units.map((unit) => unit.unit_id)
    const reusedSession = deriveLaneSessionName(runDir, 1)
    const activeSession = deriveLaneSessionName(runDir, 2)
    const fakeCli = statefulFakePlaywrightCli(runDir, [reusedSession, activeSession])

    process.env.QA_APP_URL = 'https://tec-l-9.example/MicroStrategyLibrary'
    process.env.QA_BROWSER_HEADLESS = 'true'
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'u1'
    process.env.QA_LANE_1_PASS = 'old-u1-password'
    process.env.QA_LANE_2_USER = 'u2'
    process.env.QA_LANE_2_PASS = 'u2-password'
    process.env.QA_LIBRARY_USER3_PASS = 'selected-u3-password'
    process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN = fakeCli.path
    process.env.QA_STRATEGY_TEST_REPO_ROOT = repoRoot
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      project: 'V3-SLOT-FILL', headless: true,
      envs: { library: { users: { user3: { user: 'u3', pass_env: 'QA_LIBRARY_USER3_PASS' } } } },
    }))
    for (const name of ['u1', 'u2', 'u3']) {
      await recordVerb({
        repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
        object: inventoryUser(name, ['login', ...(name === 'u3' ? ['replacement-only'] : [])]),
      })
    }
    writeFileSync(join(runDir, V3_JOURNAL_FILENAME), JSON.stringify({
      events: [
        { unit_id: completedId, status: 'passed', reason: null, attempt: 1, evidence: null },
        { unit_id: activeId, status: 'running', reason: null, attempt: 1, evidence: null },
      ],
      paused: false,
    }))
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id: completedId, scenario_id: completedId, attempt: 1 },
      { kind: 'scenario_end', stage: 'execution', id: completedId, scenario_id: completedId, attempt: 1 },
      { kind: 'scenario_start', stage: 'execution', id: activeId, scenario_id: activeId, attempt: 1 },
    ].map((event) => JSON.stringify({ ...event, timestamp: new Date().toISOString() })).join('\n') + '\n')
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([
      {
        stage: 'execution_v3', unit_kind: 'scenario', unit_id: completedId, generation: 1,
        output_path: join(runDir, 'scenarios', completedId, 'attempts', '1', 'result.json'),
        session: reusedSession, account_username: 'u1', parallel: true,
      },
      {
        stage: 'execution_v3', unit_kind: 'scenario', unit_id: activeId, generation: 1,
        output_path: join(runDir, 'scenarios', activeId, 'attempts', '1', 'result.json'),
        session: activeSession, account_username: 'u2', parallel: true,
      },
    ]))

    const error = await runV3Execution(stateFor(runDir, manifest), { runDir }, manifest)
      .then(() => null, (caught) => caught)
    if (error?.type !== 'SpawnSignal') throw error

    const calls = readFileSync(fakeCli.callsPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
    const closeIndex = calls.findIndex((args) => args.includes(`-s=${reusedSession}`) && args.includes('close'))
    const verifiedListIndex = calls.findIndex((args, index) => index > closeIndex && args.includes('list'))
    const usernameFillIndex = calls.findIndex((args) => args.includes('fill') && args.includes('u3'))
    const passwordFill = calls.find((args) => args.includes('fill') && args.includes('selected-u3-password'))
    expect(closeIndex).toBeGreaterThanOrEqual(0)
    expect(verifiedListIndex).toBeGreaterThan(closeIndex)
    expect(usernameFillIndex).toBeGreaterThan(verifiedListIndex)
    expect(passwordFill).toBeDefined()
    expect(calls.flat()).not.toContain('old-u1-password')
    expect(JSON.parse(readFileSync(join(runDir, 'lane_auth.json'), 'utf8')).lanes).toEqual([
      expect.objectContaining({ lane: 1, session: reusedSession, user: 'u3', status: 'authed' }),
    ])
    expect(JSON.parse(readFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), 'utf8')))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ unit_id: completedId, session: reusedSession, account_username: 'u1' }),
        expect.objectContaining({ unit_id: activeId, session: activeSession, account_username: 'u2' }),
        expect.objectContaining({ unit_id: replacementId, session: reusedSession, account_username: 'u3' }),
      ]))
  })

  it.each(['close-failed', 'list-failed', 'login-missing'])(
    'rejects a reused-session %s proof failure before replacement manifest or ledger identity',
    async (failureMode) => {
      const { runDir, manifest, replacementId } = await failedTransitionFixture(failureMode)
      const error = await runV3Execution(stateFor(runDir, manifest), { runDir }, manifest)
        .then(() => null, (caught) => caught)

      expect(error?.message).toMatch(/lane authentication failed/i)
      expect(existsSync(join(runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
      expect(JSON.parse(readFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), 'utf8')))
        .not.toEqual(expect.arrayContaining([expect.objectContaining({ unit_id: replacementId })]))
      expect(JSON.parse(readFileSync(join(runDir, 'lane_auth.json'), 'utf8')).lanes).toEqual([
        expect.objectContaining({ lane: 1, user: null, status: 'failed' }),
      ])
    },
  )

  it('launches free w1 without compressing an active w5 reservation', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'v3-active-w5-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const manifest = buildV3Manifest({
      execution_contract_schema_version: 1,
      browser_coverage_contract_version: 3,
      feature_id: 'V3-SLOT-FILL', plan_sha256: 'fixture-plan-sha',
      knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
      campaigns: [campaign(1), campaign(2)],
    })
    const [activeId, replacementId] = manifest.execution_units.map((unit) => unit.unit_id)
    const activeSession = deriveLaneSessionName(runDir, 5)
    const freeSession = deriveLaneSessionName(runDir, 1)
    const fakeCli = statefulFakePlaywrightCli(runDir, [activeSession])
    Object.assign(process.env, {
      QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
      QA_BROWSER_HEADLESS: 'true', QA_BROWSER_LANES: '5',
      QA_LANE_1_USER: 'replacement-user', QA_LANE_1_PASS: 'replacement-password',
      QA_LANE_5_USER: 'active-user', QA_LANE_5_PASS: 'active-password',
      QA_BROWSER_PLAYWRIGHT_CLI_BIN: fakeCli.path, QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
    })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      project: 'V3-SLOT-FILL', headless: true,
    }))
    for (const name of ['replacement-user', 'active-user']) {
      await recordVerb({
        repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
        object: inventoryUser(name, ['login']),
      })
    }
    writeFileSync(join(runDir, V3_JOURNAL_FILENAME), JSON.stringify({
      events: [{ unit_id: activeId, status: 'running', reason: null, attempt: 1, evidence: null }],
      paused: false,
    }))
    writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: activeId, scenario_id: activeId,
      attempt: 1, timestamp: new Date().toISOString(),
    })}\n`)
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([{
      stage: 'execution_v3', unit_kind: 'scenario', unit_id: activeId, generation: 1,
      output_path: join(runDir, 'scenarios', activeId, 'attempts', '1', 'result.json'),
      session: activeSession,
      account_username: 'active-user', parallel: true,
    }]))

    const error = await runV3Execution(stateFor(runDir, manifest), { runDir }, manifest)
      .then(() => null, (caught) => caught)
    if (error?.type !== 'SpawnSignal') throw error
    const emitted = JSON.parse(readFileSync(error.manifestPath, 'utf8'))
    expect(emitted.lane_sessions).toEqual([freeSession])
    expect(dispatchOf(emitted.requests[0]).args.label).toBe(`execute-${replacementId}`)
    expect(JSON.parse(readFileSync(join(runDir, 'context', 'lane_account_selection.json'), 'utf8')).assignments)
      .toEqual([
        expect.objectContaining({ lane: 1, unit_id: replacementId, username: 'replacement-user' }),
        expect.objectContaining({ lane: 5, unit_id: activeId, username: 'active-user' }),
      ])
  })

  it('keeps serial owner/session exact and defers one destructive cleanup to mark-scenario-dispatched', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'vs-'))
    roots.push(runDir)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const manifest = buildV3Manifest({
      execution_contract_schema_version: 1,
      browser_coverage_contract_version: 3,
      feature_id: 'V3-SLOT-FILL',
      plan_sha256: 'fixture-plan-sha',
      knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
      campaigns: [campaign(1)],
    })
    const [unitId] = manifest.execution_units.map((unit) => unit.unit_id)
    const baseSession = deriveSessionName(runDir)
    const sessionOwnerDir = join(realpathSync(runDir), 'serial owner')
    const stagingDir = join(sessionOwnerDir, '.playwright-cli', unitId)
    const stagedScreenshot = join(stagingDir, '001-survives-emission.png')
    mkdirSync(stagingDir, { recursive: true })
    writeFileSync(stagedScreenshot, 'staged-before-emission')

    process.env.QA_APP_URL = 'https://app.example/MicroStrategyLibrary'
    process.env.QA_BROWSER_HEADLESS = 'true'
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LIBRARY_DEFAULT_USER = 'serial-user'
    process.env.QA_LIBRARY_DEFAULT_PASS = 'serial-pass'
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      project: 'V3-SLOT-FILL', headless: true,
    }))

    const error = await runV3Execution(stateFor(runDir, manifest), {
      runDir,
      sessionOwnerDir,
      clearStagedScreenshots: async () => {
        throw new Error('v3 manifest emission must not clean screenshot staging')
      },
    }, manifest)
      .then(() => null, (caught) => caught)
    if (error?.type !== 'SpawnSignal') throw error
    const emitted = JSON.parse(readFileSync(error.manifestPath, 'utf8'))
    const request = emitted.requests[0]

    expect(emitted.parallel).toBeUndefined()
    expect(dispatchOf(request).env.QA_BROWSER_PW_SESSION).toBe(baseSession)
    expect(dispatchOf(request).args.output_file).toBe(
      join(runDir, 'scenarios', unitId, 'attempts', '1', 'result.json'),
    )
    expect(dispatchOf(request).args.task).toContain(`Yours is \`${baseSession}\``)
    expect(dispatchOf(request).args.task).toContain(`cd -- '${sessionOwnerDir}'`)
    expect(existsSync(stagedScreenshot)).toBe(true)
    expect(dispatchOf(request).env.QA_BROWSER_SCREENSHOT_DIR).toBe(stagingDir)

    const markArgs = [
      RUNSTAGE, 'mark-scenario-dispatched', runDir, unitId,
      '--subagent', 'qa-scenario-executor', '--manifest-path', error.manifestPath,
      '--attempt', '1',
    ]
    const firstMark = spawnResilient(process.execPath, markArgs, {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, RUN_ID: 'V3-SLOT-FILL' },
    })
    expect(firstMark.stderr).toBe('')
    expect(firstMark.status).toBe(0)
    expect(existsSync(stagedScreenshot)).toBe(false)

    const afterBooking = join(stagingDir, '002-after-booking.png')
    writeFileSync(afterBooking, 'late')
    const secondMark = spawnResilient(process.execPath, markArgs, {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, RUN_ID: 'V3-SLOT-FILL' },
    })
    expect(secondMark.status).toBe(0)
    expect(existsSync(afterBooking)).toBe(true)
    const dispatchEvents = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(dispatchEvents.filter((event) => event.kind === 'scenario_start')).toHaveLength(1)
    expect(existsSync(join(runDir, 'lane_auth.json'))).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), 'utf8')))
      .toEqual([expect.objectContaining({
        unit_id: unitId, session: baseSession, account_username: 'serial-user', parallel: false,
      })])
  }, 85000)

  it('creates fresh serial screenshot staging so mark can clean and book the scenario', { timeout: 45000 }, async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'vf-'))
    roots.push(runDir)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const manifest = buildV3Manifest({
      execution_contract_schema_version: 1,
      browser_coverage_contract_version: 3,
      feature_id: 'V3-SLOT-FILL',
      plan_sha256: 'fixture-plan-sha',
      knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
      campaigns: [campaign(1)],
    })
    const [unitId] = manifest.execution_units.map((unit) => unit.unit_id)
    const sessionOwnerDir = join(realpathSync(runDir), 'fresh owner')
    const stagingDir = join(sessionOwnerDir, '.playwright-cli', unitId)
    expect(existsSync(stagingDir)).toBe(false)

    Object.assign(process.env, {
      QA_APP_URL: 'https://app.example/MicroStrategyLibrary',
      QA_BROWSER_HEADLESS: 'true', QA_BROWSER_LANES: '2',
      QA_LIBRARY_DEFAULT_USER: 'serial-user', QA_LIBRARY_DEFAULT_PASS: 'serial-pass',
    })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      project: 'V3-SLOT-FILL', headless: true,
    }))

    const signal = await runV3Execution(stateFor(runDir, manifest), {
      runDir, sessionOwnerDir,
      clearStagedScreenshots: async () => {
        throw new Error('v3 manifest emission must not clean screenshot staging')
      },
    }, manifest).then(() => null, (caught) => caught)
    if (signal?.type !== 'SpawnSignal') throw signal
    const emitted = JSON.parse(readFileSync(signal.manifestPath, 'utf8'))
    expect(emitted.parallel).toBeUndefined()
    expect(dispatchOf(emitted.requests[0]).env.QA_BROWSER_SCREENSHOT_DIR).toBe(stagingDir)
    expect(existsSync(stagingDir)).toBe(true)

    const stagedScreenshot = join(stagingDir, '001-cleaned-at-booking.png')
    writeFileSync(stagedScreenshot, 'stale')
    const mark = spawnResilient(process.execPath, [
      RUNSTAGE, 'mark-scenario-dispatched', runDir, unitId,
      '--subagent', 'qa-scenario-executor', '--manifest-path', signal.manifestPath,
      '--attempt', '1',
    ], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, RUN_ID: 'V3-SLOT-FILL' },
    })

    expect(mark.stderr).toBe('')
    expect(mark.status).toBe(0)
    expect(existsSync(stagedScreenshot)).toBe(false)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'scenario_start', id: unitId, attempt: 1 }),
    ]))
  })
})

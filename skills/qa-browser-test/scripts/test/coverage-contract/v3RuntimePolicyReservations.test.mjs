import { afterEach, expect, it, vi } from 'vitest'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runV3Execution } from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { projectV3Scenarios } from '../../lib/coverage-contract/v3DispatchProjection.mjs'
import { ensureLanesAuthed } from '../../lib/browser-session/ensureLanesAuthed.mjs'
import { json, successfulBrowser } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { runtimePolicyFixture, read, submits, assertLaneThree,
  assertTransientRuntime } from '../dispatch-control/runtimePolicyFixtures.mjs'

const browser = vi.hoisted(() => vi.fn())
vi.mock('../../lib/browser-session/playwrightCliRunner.mjs', () => ({ runPlaywrightCli: browser }))
let fixture
afterEach(() => { if (fixture) rmSync(fixture.runDir, { recursive: true, force: true }); vi.unstubAllEnvs() })

async function seedActiveFixture(shared = false) {
  fixture = runtimePolicyFixture('runtime', 'v3')
  const name = shared ? 'shared-report' : null
  fixture.manifest = freezeManifest({ ...fixture.manifest,
    campaigns: fixture.manifest.campaigns.map((campaign) => ({ ...campaign, fixture: name })),
    execution_units: fixture.manifest.execution_units.map((unit) => ({ ...unit, fixture: name })),
    checks: fixture.manifest.checks.map((check) => ({ ...check, fixture_name: name })) })
  json(join(fixture.runDir, 'coverage_execution_manifest.json'), fixture.manifest)
  fixture.state.task = { ...fixture.state.task, scenarios: projectV3Scenarios(fixture.manifest) }
  json(fixture.state.taskPath, fixture.state.task)
  browser.mockReset().mockImplementation(successfulBrowser)
  await ensureLanesAuthed({ runDir: fixture.runDir,
    envInfo: { ...fixture.config, QA_LIBRARY_EXECUTION_POLICY: 'required-five-ai-admin-v1' }, lanes: 5 })
  const activeId = fixture.state.task.scenarios[0].id
  const session = read(fixture.runDir, 'lane_auth.json').lanes[0].session
  json(join(fixture.runDir, 'coverage_v3_unit_journal.json'), { paused: false,
    events: [{ unit_id: activeId, status: 'running', reason: null, attempt: 1, evidence: null }] })
  writeFileSync(join(fixture.runDir, 'events.jsonl'), JSON.stringify({ kind: 'scenario_start',
    id: activeId, scenario_id: activeId, stage: 'execution', attempt: 1, timestamp: new Date().toISOString() }) + '\n')
  mkdirSync(join(fixture.runDir, 'dispatch'))
  json(join(fixture.runDir, 'dispatch/stage_pool_requests.json'), [{ stage: 'execution_v3',
    unit_kind: 'scenario', unit_id: activeId, generation: 1, session, account_username: 'ai-admin-1',
    parallel: true, session_owner_dir: fixture.runDir,
    output_path: join(fixture.runDir, 'scenarios', activeId, 'attempts/1/result.json') }])
  browser.mockClear()
}

it.each(['direct', 'classic-parent'])('runtime required %s v3 preserves active lane 1 while dispatching the assigned free lanes', async (route) => {
  await seedActiveFixture()
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  const outcome = await (route === 'direct' ? runV3Execution(fixture.state, opts, fixture.manifest)
    : runExecution(fixture.state, opts)).catch((error) => error)
  expect(outcome.message).toBe('spawn')
  const requests = read(fixture.runDir, 'spawn_manifest_exec_batch.json').requests
  expect(requests).toHaveLength(2)
  expect(requests[0].dispatch.env.QA_BROWSER_PW_SESSION).toMatch(/-w2$/)
  expect(requests[0].dispatch.args.task).toContain('ai-admin-2')
  assertLaneThree(requests[1])
  expect(submits(browser)).toHaveLength(4)
  expect(browser.mock.calls.some(([args]) => args.some((arg) => arg.endsWith('-w1')))).toBe(false)
  expect(read(fixture.runDir, 'lane_auth.json').lanes).toHaveLength(5)
  assertTransientRuntime(fixture)
})

it.each(['direct', 'classic-parent'])('runtime required %s v3 holds a fixture shared with an active campaign', async (route) => {
  await seedActiveFixture(true)
  const opts = { runDir: fixture.runDir, sessionOwnerDir: fixture.runDir }
  const outcome = await (route === 'direct' ? runV3Execution(fixture.state, opts, fixture.manifest)
    : runExecution(fixture.state, opts)).catch((error) => error)
  expect(outcome.message).not.toBe('spawn')
  expect(browser).not.toHaveBeenCalled()
  expect(read(fixture.runDir, 'dispatch/stage_pool_requests.json')).toHaveLength(1)
  assertTransientRuntime(fixture)
})

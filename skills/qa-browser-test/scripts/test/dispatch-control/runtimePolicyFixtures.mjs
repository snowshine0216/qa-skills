import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { vi, expect } from 'vitest'
import { executionFixture, json } from './executionAuthenticationFixtures.mjs'
import { buildPlanAccessContext } from '../../lib/test-plan/planAccessRuntime.mjs'
import { renderLegacyPlanAccess } from '../../lib/test-plan/legacyPlanAccess.mjs'

export const POLICY = 'required-five-ai-admin-v1'
export const PASSWORD = 'runtime-password-canary-981'
export const SECRET = 'unrelated-runtime-secret-canary-982'
export const read = (root, path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
export const submits = (browser) => browser.mock.calls.filter(([args]) => args.includes('fill') && args.includes('--submit'))

export function runtimePolicyFixture(source = 'runtime', route = 'classic') {
  const fixture = executionFixture(route, { campaignCount: 3 })
  const config = { ...fixture.env, QA_LIBRARY_DEFAULT_PASS: PASSWORD, UNRELATED_RUNTIME_SECRET: SECRET,
    ...Object.fromEntries([1, 2, 3, 4, 5].map((lane) => [`QA_LANE_${lane}_PASS`, PASSWORD])) }
  const persisted = { envs: { library: { urls: { default: config.QA_APP_URL },
    users: { default: { user: 'ai-admin-1', pass_env: 'QA_LIBRARY_DEFAULT_PASS' } } } },
    ...(source === 'persisted' ? { library_execution_policy: POLICY } : {}) }
  json(join(fixture.runDir, 'context/environment.json'), persisted)
  for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value)
  vi.stubEnv('library_execution_policy', '')
  vi.stubEnv('QA_LIBRARY_EXECUTION_POLICY', source === 'runtime' ? POLICY : '')
  return { ...fixture, persisted, config }
}

export function literalScenarioThree(fixture) {
  const scenario = { ...fixture.state.task.scenarios[0], id: 'scenario-03' }
  fixture.state.task = { ...fixture.state.task, scenarios: [scenario] }
  json(fixture.state.taskPath, fixture.state.task)
  const authored = '# Test Progress\n## Scenarios\n### scenario-03 — Assigned report (P0)\n**Status:** ⏳ Pending\n**Steps:**\n1. [ ] Open the report.\n**Expected:** It renders\n'
  const access = buildPlanAccessContext({ envInfo: fixture.persisted, config: fixture.config })
  const plan = renderLegacyPlanAccess(authored, { scenarios: [{ id: 'scenario-03' }] }, access)
  writeFileSync(join(fixture.runDir, 'test_progress.md'), plan)
  expect(plan).toContain('Lane 3: navigate')
  expect(plan).toContain('sign in as ai-admin-3')
  return plan
}

export function assertTransientRuntime(fixture) {
  expect(read(fixture.runDir, 'context/environment.json')).toEqual(fixture.persisted)
  expect(JSON.stringify(read(fixture.runDir, 'task.json'))).not.toContain('library_execution_policy')
  expect(JSON.stringify(read(fixture.runDir, 'task.json'))).not.toContain('QA_LIBRARY_EXECUTION_POLICY')
  const inspect = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) inspect(path)
      else if (/\.jsonl?$/.test(entry.name)) {
        const text = readFileSync(path, 'utf8')
        expect(text, path).not.toContain(PASSWORD)
        expect(text, path).not.toContain(SECRET)
        expect(text, path).not.toContain('UNRELATED_RUNTIME_SECRET')
      }
    }
  }
  inspect(fixture.runDir)
}

export function assertLaneThree(request) {
  expect(request.dispatch.env.QA_BROWSER_PW_SESSION).toMatch(/-w3$/)
  expect(request.dispatch.args.task).toContain('ai-admin-3')
  expect(request.dispatch.args.task).toContain('QA_LANE_3_PASS')
}

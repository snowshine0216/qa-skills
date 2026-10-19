import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { executionFixture, json } from './executionAuthenticationFixtures.mjs'

export const capabilityRoot = () => mkdtempSync(join(tmpdir(), 'cap-root-'))

export async function recordCapabilities(repoRoot, capabilities = ['report-authoring']) {
  for (let lane = 1; lane <= 5; lane += 1) {
    await recordVerb({ repoRoot, envId: 'synthetic', scannedAt: '2026-10-19T00:00:00Z',
      object: { name: `ai-admin-${lane}`, username: `ai-admin-${lane}`,
        object_type: 'user', object_id: `user-${lane}`, capabilities } })
  }
}

export function capabilityExecutionFixture(route, { campaignCount = 1 } = {}) {
  const fixture = executionFixture(route, { requiredCapabilities: ['report-authoring'], campaignCount })
  fixture.state.task = { ...fixture.state.task, scenarios: fixture.state.task.scenarios.map((scenario) => ({
    ...scenario, required_user_capabilities: ['report-authoring'],
  })) }
  json(fixture.state.taskPath, fixture.state.task)
  return fixture
}

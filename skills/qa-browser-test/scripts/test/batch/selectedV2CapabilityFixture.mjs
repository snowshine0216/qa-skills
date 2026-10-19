import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { json } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { read, setup } from './capabilityAuthenticationFixtures.mjs'

export async function selectedV2CapabilityFixture(browser, roots, input = {}) {
  const fixture = await setup(browser, roots, { ...input, literal: true })
  const manifest = read(fixture, 'coverage_execution_manifest.json')
  json(join(fixture.runDir, 'coverage_execution_manifest.json'), { ...manifest,
    source_scenarios: manifest.source_scenarios.map((scenario) => ({ ...scenario, priority: 'P1' })),
    execution_units: manifest.execution_units.map((unit) => ({ ...unit, priority: 'P1' })),
  })
  const task = read(fixture, 'task.json')
  json(fixture.state.taskPath, { ...task, scenarios: task.scenarios.map(({ required_user_capabilities, ...scenario }) => ({
    ...scenario, priority: 'P1',
  })) })
  const progressPath = join(fixture.runDir, 'test_progress.md')
  writeFileSync(progressPath, readFileSync(progressPath, 'utf8').replace('(P0)', '(P1)'))
  return fixture
}

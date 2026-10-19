import { join } from 'node:path'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { projectV3Scenarios } from '../../lib/coverage-contract/v3DispatchProjection.mjs'
import { json } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { setup } from './capabilityAuthenticationFixtures.mjs'

export async function selectedCapabilityFixture(browser, roots, input = {}) {
  const fixture = await setup(browser, roots, input)
  const manifest = freezeManifest({ ...fixture.manifest,
    campaigns: fixture.manifest.campaigns.map((campaign) => ({ ...campaign, priority: 'P1' })),
    execution_units: fixture.manifest.execution_units.map((unit) => ({ ...unit, priority: 'P1' })),
  })
  json(join(fixture.runDir, 'coverage_execution_manifest.json'), manifest)
  json(fixture.state.taskPath, { ...fixture.state.task, scenarios: projectV3Scenarios(manifest) })
  return { ...fixture, manifest }
}

export function selectMixedBatch(fixture) {
  const manifest = freezeManifest({ ...fixture.manifest,
    campaigns: fixture.manifest.campaigns.map((campaign, index) => ({
      ...campaign, priority: index === 1 ? 'P1' : 'P0',
    })),
    execution_units: fixture.manifest.execution_units.map((unit, index) => ({ ...unit,
      priority: index === 1 ? 'P1' : 'P0',
      required_user_capabilities: index === 0 ? ['unselected-capability'] : index === 1 ? ['report-authoring'] : [],
    })),
  })
  const scenarios = projectV3Scenarios(manifest)
  json(join(fixture.runDir, 'coverage_execution_manifest.json'), manifest)
  json(fixture.state.taskPath, { ...fixture.state.task, scenarios: [scenarios[2], scenarios[1]] })
}

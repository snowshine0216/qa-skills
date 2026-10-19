import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { executionFixture, json } from '../dispatch-control/executionAuthenticationFixtures.mjs'

export const UNIT = 'scenario-03--Library-Report--authoring'
const plan = `# Test Progress
<!-- coverage_contract_version: 2 -->
## Scenarios
### scenario-03--Library-Report--authoring — Assigned report (P0)
**Status:** ⏳ Pending
**Coverage depth:** master
**Uses:** (none)
**Fixture:** (none)
**Depends on:** (none)
**Setup:** Navigate to https://synthetic.invalid/MicroStrategyLibrary and sign in as ai-admin-3.
**Checks:**
- [ ] \`check-author\` Open the report — It renders
**Expected:** It renders
**Notes:** Requires verified report-authoring for the assigned account.
`

export function literalCapabilityFixture() {
  const fixture = executionFixture('classic')
  const manifest = { coverage_contract_version: 2, content_hash: 'literal-report-capability',
    source_scenarios: [{ id: 'scenario-03', title: 'Assigned report', priority: 'P0' }],
    execution_units: [{ id: UNIT, unit_id: UNIT, source_scenario_id: 'scenario-03',
      surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master',
      priority: 'P0', route: 'browser', initial_status: 'pending', required_user_capabilities: ['report-authoring'] }],
    checks: [{ check_id: 'check-author', check_kind: 'acceptance', unit_id: UNIT,
      source_scenario_id: 'scenario-03', action: 'Open the report', expected: 'It renders',
      coverage_depth: 'master', status_kind: 'required' }], dependencies: [] }
  json(join(fixture.runDir, 'coverage_execution_manifest.json'), manifest)
  json(fixture.state.taskPath, { ...fixture.state.task, scenarios: [{ id: UNIT, title: 'Assigned report',
    priority: 'P0', status: 'pending', depends_on: [], required_user_capabilities: ['report-authoring'] }] })
  writeFileSync(join(fixture.runDir, 'test_progress.md'), plan)
  return fixture
}

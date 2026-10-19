import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderUnitScaffold } from '../../lib/test-plan/progressScaffold.mjs'
import { json } from '../dispatch-control/executionAuthenticationFixtures.mjs'
import { read } from './capabilityAuthenticationFixtures.mjs'

export const fixturelessId = (n) => `scenario-${String(n).padStart(2, '0')}--Library-Report--authoring`

export function renderFixturelessUnits(fixture, numbers = [3, 4], capabilitiesByUnit = []) {
  const original = read(fixture, 'coverage_execution_manifest.json')
  const units = numbers.map((n, index) => ({ ...original.execution_units[0], id: fixturelessId(n),
    source_scenario_id: `scenario-${String(n).padStart(2, '0')}`, required_user_capabilities: capabilitiesByUnit[index] ?? [] }))
  const manifest = { ...original, execution_units: units,
    source_scenarios: units.map((unit) => ({ id: unit.source_scenario_id, title: unit.id, priority: 'P0' })),
    checks: units.map((unit, index) => ({ ...original.checks[0], check_id: `check-${index}`,
      unit_id: unit.id, source_scenario_id: unit.source_scenario_id })),
  }
  json(join(fixture.runDir, 'coverage_execution_manifest.json'), manifest)
  json(fixture.state.taskPath, { ...read(fixture, 'task.json'), scenarios: units.map((unit) => ({
    id: unit.id, title: unit.id, status: 'pending', priority: 'P0', depends_on: [],
  })) })
  const text = '<!-- coverage_contract_version: 2 -->\n' + units.map((unit) => renderUnitScaffold(unit, manifest)).join('\n')
  writeFileSync(join(fixture.runDir, 'test_progress.md'), text)
  return { text, manifest, units }
}

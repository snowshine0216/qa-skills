import { describe, expect, it } from 'vitest'
import { assertUnitParity } from '../../lib/progress-tracking/progressParity.mjs'
import { renderUnitScaffold } from '../../lib/test-plan/progressScaffold.mjs'

const unit = { id: 'scenario-01--Library-Report--authoring', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }
const manifest = { execution_units: [unit], checks: [{ unit_id: unit.id, check_id: 'check-one', dimension: 'type', value: 'Date' }], dependencies: [] }
const structural = (text) => ({ shards: [{ blocks: [{ id: unit.id, text }] }] })
describe('manifest-owned unit parity', () => {
  it('preserves planner setup while rejecting altered check text', () => {
    const scaffold = renderUnitScaffold(unit, manifest)
    expect(() => assertUnitParity(structural(scaffold.replace('<natural language instruction — navigate to the fixture and prepare for checks>', 'Authored setup')), manifest, null)).not.toThrow()
    expect(() => assertUnitParity(structural(scaffold.replace('type = Date', 'type = Wrong')), manifest, null)).toThrow('PROGRESS_UNIT_PARITY_VIOLATION')
  })
})

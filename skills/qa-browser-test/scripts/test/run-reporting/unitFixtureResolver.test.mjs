import { describe, it, expect } from 'vitest'
import { fixtureNamesForUnit, withManifestUses } from '../../lib/run-reporting/unitFixtureResolver.mjs'
import { buildV3ParsedScenarios } from '../../lib/run-reporting/reproReportBuilder.mjs'

const UNIT_ID = 'scenario-01--Library-Report--authoring'

function v3Unit() {
  return {
    unit_id: UNIT_ID,
    surface: 'Library-Report',
    mode: 'authoring',
    campaign_id: 'c1',
    display_id: 'S01',
    check_ids: ['chk-1', 'chk-2'],
  }
}

function v3Manifest(overrides = {}) {
  return {
    coverage_contract_version: 3,
    execution_units: [v3Unit()],
    campaigns: [{ id: 'c1', scenario_titles: ['t'] }],
    checks: [
      { check_id: 'chk-1', unit_id: UNIT_ID, fixture_name: 'RPT_S36_AddRF', action: 'Open RPT_S36_AddRF', oracle: 'The report opens' },
      { check_id: 'chk-2', unit_id: UNIT_ID, fixture_name: 'RPT_S36_AddRF', action: 'Inspect the report grid', oracle: 'The grid is visible' },
    ],
    fixture_groups: [],
    ...overrides,
  }
}

describe('fixtureNamesForUnit + withManifestUses', () => {
  it('fixtureNamesForUnit returns the de-duplicated fixture_name list for a v3 unit and buildV3ParsedScenarios exposes it as uses', () => {
    const manifest = v3Manifest()
    expect(fixtureNamesForUnit({ manifest, unitId: UNIT_ID })).toEqual(['RPT_S36_AddRF'])
    expect(buildV3ParsedScenarios(manifest).get(UNIT_ID).uses).toEqual(['RPT_S36_AddRF'])
  })

  it('falls back to a unique fixture_groups row matching the unit surface and mode', () => {
    const manifest = v3Manifest({
      checks: [],
      fixture_groups: [{ surface: 'Library-Report', mode: 'authoring', fixture: 'RPT_X' }],
    })
    expect(fixtureNamesForUnit({ manifest, unitId: UNIT_ID })).toEqual(['RPT_X'])
  })

  it('returns [] when neither checks nor fixture_groups name a fixture', () => {
    const manifest = v3Manifest({ checks: [], fixture_groups: [] })
    expect(fixtureNamesForUnit({ manifest, unitId: UNIT_ID })).toEqual([])
  })

  it('returns [] when matching fixture_groups share more than one fixture name', () => {
    const manifest = v3Manifest({
      checks: [],
      fixture_groups: [
        { surface: 'Library-Report', mode: 'authoring', fixture: 'RPT_X' },
        { surface: 'Library-Report', mode: 'authoring', fixture: 'RPT_Y' },
      ],
    })
    expect(fixtureNamesForUnit({ manifest, unitId: UNIT_ID })).toEqual([])
  })

  it('joins checks by check_ids when fixture_name is present but unit_id is omitted', () => {
    const manifest = v3Manifest({
      checks: [
        { check_id: 'chk-1', fixture_name: 'RPT_JOIN_A' },
        { check_id: 'chk-2', fixture_name: 'RPT_JOIN_B' },
      ],
    })
    expect(fixtureNamesForUnit({ manifest, unitId: UNIT_ID })).toEqual(['RPT_JOIN_A', 'RPT_JOIN_B'])
  })

  it('withManifestUses fills empty v2 uses from checks bound by unit_id', () => {
    const v2Manifest = {
      coverage_contract_version: 2,
      execution_units: [{ id: UNIT_ID, surface: 'Library-Report', mode: 'authoring' }],
      checks: [{ check_id: 'chk-1', unit_id: UNIT_ID, fixture_name: 'RPT_S36_AddRF', action: 'Open RPT_S36_AddRF', oracle: 'The report opens' }],
    }
    expect(withManifestUses({ id: UNIT_ID, uses: [] }, v2Manifest).uses).toEqual(['RPT_S36_AddRF'])
  })

  it('withManifestUses leaves a parsed unit with non-empty uses unchanged', () => {
    const parsed = { id: UNIT_ID, uses: ['KEEP_ME'] }
    expect(withManifestUses(parsed, v3Manifest())).toBe(parsed)
  })
})

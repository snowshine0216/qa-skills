// S5.1 (qbt-report-families/v1): the pure family/title projection every S5 report
// consumer reads — the final report's Excluded-by-scope block and its per-unit
// headings here, the campaign rollup in S5.3. Keyed by execution-unit id; grouped by
// source scenario (v2), campaign (v3) or the first `--` segment (no manifest).
import { describe, it, expect } from 'vitest'
import { buildReportFamilies, familyKeyCompare } from '../../lib/run-reporting/reportFamilies.mjs'

const V2_MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [
    { id: 'scenario-2', title: 'Metric formatting', priority: 'P1' },
    { id: 'scenario-10', title: null, priority: 'P1' },
  ],
  execution_units: [
    { id: 'scenario-2--Library-Report--authoring', source_scenario_id: 'scenario-2', kind: 'browser' },
    { id: 'scenario-2--Library-Report--consumption', source_scenario_id: 'scenario-2', kind: 'browser' },
    { id: 'scenario-10--BIWeb-Dashboard--authoring', source_scenario_id: 'scenario-10', kind: 'browser' },
  ],
}

const V3_MANIFEST = {
  coverage_contract_version: 3,
  campaigns: [
    { id: 'campaign_00000001', display_id: 'CMP-1', scenario_titles: ['Save keeps the prompt', null, 'Save As renames it'] },
    { id: 'campaign_00000002', display_id: 'CMP-2', scenario_titles: [] },
  ],
  execution_units: [
    { unit_id: 'campaign_00000001:master', campaign_id: 'campaign_00000001', display_id: 'CMP-1:master', role: 'master' },
    { unit_id: 'campaign_00000001:canary:mandatory:Library-Report', campaign_id: 'campaign_00000001', display_id: 'CMP-1:canary-1', role: 'canary' },
    { unit_id: 'campaign_00000002:master', campaign_id: 'campaign_00000002', display_id: 'CMP-2:master', role: 'master' },
  ],
}

describe('buildReportFamilies', () => {
  it('buildReportFamilies keys v2 units by source_scenario_id with source_scenarios titles', () => {
    const families = buildReportFamilies({ coverageManifest: V2_MANIFEST, plannedScenarios: [] })

    expect(families.unit_families).toEqual({
      'scenario-2--Library-Report--authoring': 'scenario-2',
      'scenario-2--Library-Report--consumption': 'scenario-2',
      'scenario-10--BIWeb-Dashboard--authoring': 'scenario-10',
    })
    expect(families.family_titles).toEqual({ 'scenario-2': 'Metric formatting', 'scenario-10': null })
    expect(families.unit_titles).toEqual({
      'scenario-2--Library-Report--authoring': 'Metric formatting',
      'scenario-2--Library-Report--consumption': 'Metric formatting',
      'scenario-10--BIWeb-Dashboard--authoring': null,
    })
  })

  it("buildReportFamilies keys v3 units by unit_id to campaign_id and joins scenario_titles with ' | ', never display_id", () => {
    const families = buildReportFamilies({ coverageManifest: V3_MANIFEST, plannedScenarios: [] })

    expect(families.unit_families).toEqual({
      'campaign_00000001:master': 'campaign_00000001',
      'campaign_00000001:canary:mandatory:Library-Report': 'campaign_00000001',
      'campaign_00000002:master': 'campaign_00000002',
    })
    expect(families.family_titles).toEqual({
      campaign_00000001: 'Save keeps the prompt | Save As renames it',
      campaign_00000002: null,
    })
    expect(families.unit_titles['campaign_00000001:canary:mandatory:Library-Report']).toBe('Save keeps the prompt | Save As renames it')
    expect(families.unit_titles['campaign_00000002:master']).toBeNull()
    expect(JSON.stringify(families)).not.toContain('CMP-')
  })

  it('buildReportFamilies falls back to scenarioIdOfUnitId and the planned scenario title when there is no manifest', () => {
    const families = buildReportFamilies({
      coverageManifest: null,
      plannedScenarios: [
        { id: 'scenario-04--Library-Report--authoring', title: 'Banner renders', status: 'pass' },
        { id: 'scenario-05', title: null, status: 'pending' },
      ],
    })

    expect(families.unit_families).toEqual({
      'scenario-04--Library-Report--authoring': 'scenario-04',
      'scenario-05': 'scenario-05',
    })
    expect(families.family_titles).toEqual({ 'scenario-04': 'Banner renders', 'scenario-05': null })
    expect(families.unit_titles).toEqual({
      'scenario-04--Library-Report--authoring': 'Banner renders',
      'scenario-05': null,
    })
  })

  it('returns plain JSON-able maps and never mutates its inputs', () => {
    const manifest = structuredClone(V2_MANIFEST)
    const planned = [{ id: 'x--y', title: 'T' }]
    const families = buildReportFamilies({ coverageManifest: manifest, plannedScenarios: planned })

    expect(JSON.parse(JSON.stringify(families))).toEqual(families)
    expect(manifest).toEqual(V2_MANIFEST)
    expect(planned).toEqual([{ id: 'x--y', title: 'T' }])
  })
})

describe('familyKeyCompare', () => {
  // The packet's contract is the definition: numeric on two `scenario-NN` keys, else
  // String.prototype.localeCompare({ numeric: true }) — under which `campaign_*` sorts
  // BEFORE `scenario-*` (c < s). The expectedTests entry names the mixed case the other
  // way round; the contract's definition wins, and the mixed ordering is pinned here as
  // the definition yields it.
  it('familyKeyCompare orders scenario-2 before scenario-10 and campaign keys beside scenario keys by localeCompare', () => {
    const keys = ['scenario-10', 'campaign_00000002', 'scenario-2', 'campaign_00000001', 'scenario-1']
    expect([...keys].sort(familyKeyCompare)).toEqual([
      'campaign_00000001', 'campaign_00000002', 'scenario-1', 'scenario-2', 'scenario-10',
    ])
    expect(familyKeyCompare('scenario-2', 'scenario-10')).toBeLessThan(0)
    expect(familyKeyCompare('scenario-10', 'scenario-2')).toBeGreaterThan(0)
    expect(familyKeyCompare('scenario-7', 'scenario-7')).toBe(0)
  })

  it('sorts unit ids naturally too — scenario-2 units before scenario-10 units', () => {
    const ids = ['scenario-10--A--b', 'scenario-2--A--b', 'scenario-2--A--a']
    expect([...ids].sort(familyKeyCompare)).toEqual(['scenario-2--A--a', 'scenario-2--A--b', 'scenario-10--A--b'])
  })
})

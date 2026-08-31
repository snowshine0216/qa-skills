import { describe, expect, it } from 'vitest'
import { reconcileCoverage } from '../../lib/coverage/reconcileCoverage.mjs'

const requirement = (id, extra = {}) => ({
  id,
  source_kind: 'qpo_sidecar',
  title: `Requirement ${id}`,
  priority: 'P1',
  targets: [{ surface: 'Library-Report', mode: 'consumption' }],
  steps: [{ action: 'Open the item', expected: 'The stamp is valid' }],
  ...extra,
})

const coverageRow = (requirementId, extra = {}) => ({
  requirement_id: requirementId,
  disposition: 'selected_case',
  case_ids: ['TC1'],
  evidence_refs: [],
  rationale: '',
  ...extra,
})

const selectedCase = (extra = {}) => ({
  id: 'TC1',
  spec_path: 'tests/wdio/specs/regression/reportEditor/reportSqlView/ReportEditor_sqlView_1.spec.js',
  purpose: 'First open',
  objects: ['Catalog item'],
  modes: ['consumption'],
  source_requirement_ids: ['req_aaaaaaa1'],
  ...extra,
})

const valid = () => ({
  requirements: [
    requirement('req_aaaaaaa1'),
    requirement('req_aaaaaaa2'),
    requirement('req_aaaaaaa3'),
    requirement('req_aaaaaaa4'),
  ],
  coverage_map: [
    coverageRow('req_aaaaaaa1'),
    coverageRow('req_aaaaaaa2', {
      disposition: 'lower_level',
      case_ids: [],
      evidence_refs: ['qa_plan_final.md#scenario-02'],
    }),
    coverageRow('req_aaaaaaa3', {
      disposition: 'deferred',
      case_ids: [],
      rationale: 'No deterministic WDIO fixture',
    }),
    coverageRow('req_aaaaaaa4', {
      disposition: 'out_of_scope',
      case_ids: [],
      rationale: 'Desktop-only surface',
    }),
  ],
  selected_cases: [selectedCase()],
})

describe('reconcileCoverage', () => {
  it('accepts one typed disposition per requirement', () => {
    expect(reconcileCoverage(valid())).toEqual({ ok: true, errors: [] })
  })

  it('does not mutate the input ledgers', () => {
    const input = valid()
    const frozenMap = input.coverage_map
    reconcileCoverage(input)
    expect(input.coverage_map).toBe(frozenMap)
    expect(input.coverage_map).toHaveLength(4)
  })

  it('fails when a requirement id has no coverage_map row', () => {
    const input = valid()
    input.coverage_map = input.coverage_map.filter((row) => row.requirement_id !== 'req_aaaaaaa2')
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('requirement req_aaaaaaa2 has no coverage_map row')
  })

  it('fails when coverage_map omits a requirement entirely', () => {
    const input = valid()
    input.coverage_map = []
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      'requirement req_aaaaaaa1 has no coverage_map row',
      'requirement req_aaaaaaa2 has no coverage_map row',
      'requirement req_aaaaaaa3 has no coverage_map row',
      'requirement req_aaaaaaa4 has no coverage_map row',
    ]))
  })

  it('fails when coverage_map duplicates a requirement_id', () => {
    const input = valid()
    input.coverage_map = [...input.coverage_map, coverageRow('req_aaaaaaa1')]
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('coverage_map[4] duplicates requirement_id req_aaaaaaa1')
  })

  it('fails when coverage_map points at an unknown requirement_id', () => {
    const input = valid()
    input.coverage_map = [...input.coverage_map, coverageRow('req_deadbeef')]
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('coverage_map[4].requirement_id is not in requirements')
  })

  it('fails when selected_case case_ids are missing from selected_cases', () => {
    const input = valid()
    input.coverage_map = input.coverage_map.map((row) => (
      row.requirement_id === 'req_aaaaaaa1'
        ? { ...row, case_ids: ['TC-MISSING'] }
        : row
    ))
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('coverage_map[0].case_ids[0] is not in selected_cases')
  })

  it('fails when selected_case has an empty case_ids array', () => {
    const input = valid()
    input.coverage_map = input.coverage_map.map((row) => (
      row.requirement_id === 'req_aaaaaaa1' ? { ...row, case_ids: [] } : row
    ))
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('coverage_map[0].case_ids must be a non-empty array')
  })

  it('fails when a selected case source_requirement_ids id is unknown', () => {
    const input = valid()
    input.selected_cases = [selectedCase({ source_requirement_ids: ['req_missing'] })]
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'selected_cases[0].source_requirement_ids[0] is not in requirements',
    )
  })

  it('fails when lower_level has no evidence_refs', () => {
    const input = valid()
    input.coverage_map = input.coverage_map.map((row) => (
      row.requirement_id === 'req_aaaaaaa2' ? { ...row, evidence_refs: [] } : row
    ))
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'coverage_map[1].evidence_refs must include a non-empty string',
    )
  })

  it('fails when deferred has an empty rationale', () => {
    const input = valid()
    input.coverage_map = input.coverage_map.map((row) => (
      row.requirement_id === 'req_aaaaaaa3' ? { ...row, rationale: '   ' } : row
    ))
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('coverage_map[2].rationale must be a non-empty string')
  })

  it('fails when out_of_scope has an empty rationale', () => {
    const input = valid()
    input.coverage_map = input.coverage_map.map((row) => (
      row.requirement_id === 'req_aaaaaaa4' ? { ...row, rationale: '' } : row
    ))
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain('coverage_map[3].rationale must be a non-empty string')
  })

  it('fails when lower_level or deferred still names case_ids', () => {
    const lower = valid()
    lower.coverage_map = lower.coverage_map.map((row) => (
      row.requirement_id === 'req_aaaaaaa2' ? { ...row, case_ids: ['TC1'] } : row
    ))
    expect(reconcileCoverage(lower).errors).toContain(
      'coverage_map[1].case_ids must be an empty array',
    )

    const deferred = valid()
    deferred.coverage_map = deferred.coverage_map.map((row) => (
      row.requirement_id === 'req_aaaaaaa3' ? { ...row, case_ids: ['TC1'] } : row
    ))
    expect(reconcileCoverage(deferred).errors).toContain(
      'coverage_map[2].case_ids must be an empty array',
    )
  })

  it('fails on an unknown disposition', () => {
    const input = valid()
    input.coverage_map = input.coverage_map.map((row) => (
      row.requirement_id === 'req_aaaaaaa1' ? { ...row, disposition: 'manual' } : row
    ))
    const result = reconcileCoverage(input)
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'coverage_map[0].disposition is not one of selected_case, lower_level, deferred, out_of_scope',
    )
  })
})

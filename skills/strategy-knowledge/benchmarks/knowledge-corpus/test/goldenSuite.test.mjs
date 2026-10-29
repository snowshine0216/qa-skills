import { describe, expect, it } from 'vitest'
import { evaluateGoldenCase } from '../lib/goldenSuite.mjs'

const digest = character => `sha256:${character.repeat(64)}`
const definition = { case_id: 'X-1', status: 'approved', source_kind: 'xmindmark', roots: 1, leaves: 2, baseline: { overall_recall: 1 }, facet_coverage: {} }
const gates = { p0_p1_recall: 1, unsupported_scenario_rate_max: 0.05, duplicate_rate_max: 0.05 }
const record = () => ({
  case_id: 'X-1', source: { artifact_id: 'source', digest: digest('a'), source_kind: 'xmindmark' },
  hierarchy: { schema_version: 2, digest: digest('b'), glossary_snapshot_digest: digest('c'), roots: [{ node_id: 'r' }], nodes: [
    { node_id: 'r', parent_id: null, depth: 0, order: 0, structural_kind: 'attachment-root' },
    { node_id: 'g', parent_id: 'r', depth: 1, order: 0, structural_kind: 'branch' },
    { node_id: 'l1', parent_id: 'g', depth: 2, order: 0, structural_kind: 'leaf' },
    { node_id: 'l2', parent_id: 'g', depth: 2, order: 1, structural_kind: 'leaf' },
  ] },
  coverage: { hierarchy_digest: digest('b'), glossary_snapshot_digest: digest('c'), leaves: [{ id: 'L1', source_node_id: 'l1' }, { id: 'L2', source_node_id: 'l2' }] },
  obligations: [{ obligation_id: 'O1', source_leaf_id: 'L1', priority: 'P1' }, { obligation_id: 'O2', source_leaf_id: 'L2', priority: 'P1' }],
  dispositions: [{ disposition: 'mapped', obligation_id: 'O1', scenario_id: 'S1' }, { disposition: 'mapped', obligation_id: 'O2', scenario_id: 'S1' }],
  glossaryExpansions: { glossary_snapshot_digest: digest('c') },
})

describe('hierarchy-aware golden evaluation', () => {
  it('credits every mapped obligation carried by one grouped scenario', () => {
    const result = evaluateGoldenCase(definition, record(), gates, digest('c'))
    expect(result).toMatchObject({ passed: true, metrics: { overall_recall: 1 }, hierarchy_metrics: { leaf_denominator: 2 } })
    expect(result.details.scenario_count).toBe(1)
  })

  it('fails when one terminal leaf is dropped and reports hierarchy reordering', () => {
    const input = record()
    input.dispositions = input.dispositions.slice(0, 1)
    input.hierarchy.nodes = [input.hierarchy.nodes[0], input.hierarchy.nodes[1], input.hierarchy.nodes[3], input.hierarchy.nodes[2]]
    const result = evaluateGoldenCase(definition, input, gates, digest('c'))
    expect(result.passed).toBe(false)
    expect(result.metrics.overall_recall).toBe(0.5)
    expect(result.hierarchy_metrics).toMatchObject({ sibling_order_accuracy: 0, leaf_denominator: 2 })
    expect(result.failures).toEqual(expect.arrayContaining(['hierarchy:sibling-order-drift']))
  })
})

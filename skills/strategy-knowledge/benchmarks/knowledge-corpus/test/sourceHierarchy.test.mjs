import { describe, expect, it } from 'vitest'
import { computeHierarchyMetrics, groupScenarioRows, validateHierarchyCase } from '../lib/hierarchyEvaluation.mjs'

const digest = character => `sha256:${character.repeat(64)}`
const fixture = () => ({
  source: { artifact_id: 'source', digest: digest('a'), source_kind: 'xmindmark' },
  hierarchy: { schema_version: 2, digest: digest('b'), glossary_snapshot_digest: digest('c'), roots: [{ node_id: 'r' }], nodes: [
    { node_id: 'r', parent_id: null, depth: 0, order: 0, structural_kind: 'attachment-root' },
    { node_id: 'g', parent_id: 'r', depth: 1, order: 0, structural_kind: 'branch' },
    { node_id: 'l1', parent_id: 'g', depth: 2, order: 0, structural_kind: 'leaf' },
    { node_id: 'l2', parent_id: 'g', depth: 2, order: 1, structural_kind: 'leaf' },
  ] },
  coverage: { hierarchy_digest: digest('b'), glossary_snapshot_digest: digest('c'), leaves: [
    { id: 'L1', source_node_id: 'l1' }, { id: 'L2', source_node_id: 'l2' },
  ] },
  obligations: [
    { obligation_id: 'O1', source_leaf_id: 'L1', priority: 'P1' },
    { obligation_id: 'O2', source_leaf_id: 'L2', priority: 'P1' },
  ],
  dispositions: [
    { disposition: 'mapped', obligation_id: 'O1', scenario_id: 'S1' },
    { disposition: 'mapped', obligation_id: 'O2', scenario_id: 'S1' },
  ],
  glossaryExpansions: { glossary_snapshot_digest: digest('c') },
})

describe('hierarchical golden compatibility', () => {
  it('groups many terminal leaves into one scenario without scoring internal groups', () => {
    const record = fixture()
    expect(groupScenarioRows(record)).toEqual([expect.objectContaining({ scenario_id: 'S1', obligation_ids: ['O1', 'O2'] })])
    expect(computeHierarchyMetrics(record)).toMatchObject({ leaf_denominator: 2, internal_group_count: 1, branch_preservation: 1, sibling_order_accuracy: 1 })
  })

  it('reports reordered siblings and glossary drift without changing the leaf denominator', () => {
    const record = fixture()
    record.hierarchy.nodes = [record.hierarchy.nodes[0], record.hierarchy.nodes[1], record.hierarchy.nodes[3], record.hierarchy.nodes[2]]
    record.glossaryExpansions.glossary_snapshot_digest = digest('d')
    expect(computeHierarchyMetrics(record)).toMatchObject({ leaf_denominator: 2, sibling_order_accuracy: 0 })
    expect(validateHierarchyCase(record, { roots: 1, leaves: 2 }, digest('c'))).toEqual(expect.arrayContaining(['glossary-snapshot-stale']))
  })
})

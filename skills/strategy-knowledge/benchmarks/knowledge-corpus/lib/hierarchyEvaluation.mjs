const ratio = (numerator, denominator) => denominator ? Number((numerator / denominator).toFixed(6)) : 1
const unique = values => [...new Set(values)]

export function groupScenarioRows(record) {
  const sourceRef = record.source ? `${record.source.artifact_id}@${record.source.digest}` : null
  const mapped = (record.dispositions ?? []).filter(item => item.disposition === 'mapped' && item.scenario_id)
  const ids = unique(mapped.map(item => item.scenario_id))
  return ids.map(scenarioId => {
    const dispositions = mapped.filter(item => item.scenario_id === scenarioId)
    return {
      scenario_id: scenarioId,
      obligation_ids: unique(dispositions.map(item => item.obligation_id).filter(Boolean)),
      evidence_refs: unique([sourceRef, ...dispositions.map(item => item.evidence).filter(Boolean)].filter(Boolean)),
      normalized_text: scenarioId,
    }
  })
}

const parentIntegrity = hierarchy => {
  const byId = new Map((hierarchy?.nodes ?? []).map(node => [node.node_id, node]))
  const children = (hierarchy?.nodes ?? []).filter(node => node.parent_id !== null)
  const valid = children.filter(node => {
    const parent = byId.get(node.parent_id)
    return parent && node.depth === parent.depth + 1
  })
  return ratio(valid.length, children.length)
}
const siblingOrder = hierarchy => {
  const parents = unique((hierarchy?.nodes ?? []).map(node => node.parent_id ?? '__roots__'))
  const groups = parents.map(parent => (hierarchy.nodes ?? []).filter(node => (node.parent_id ?? '__roots__') === parent))
    .filter(nodes => nodes.length > 1)
  const ordered = groups.filter(nodes => nodes.every((node, index) => node.order === index))
  return ratio(ordered.length, groups.length)
}
const sectionPlacement = record => {
  const mapped = (record.dispositions ?? []).filter(item => item.disposition === 'mapped')
  return ratio(mapped.filter(item => item.section_match !== false).length, mapped.length)
}
const effectiveLeafIds = hierarchy => {
  const nodes = hierarchy?.nodes ?? []
  const meaningful = nodes.filter(node => node.raw_text === undefined || node.raw_text.trim() !== '')
  const parentIds = new Set(meaningful.map(node => node.parent_id).filter(Boolean))
  return new Set(meaningful.filter(node => !parentIds.has(node.node_id)).map(node => node.node_id))
}

export function computeHierarchyMetrics(record) {
  const nodes = record.hierarchy?.nodes ?? []
  const projected = new Set((record.coverage?.leaves ?? []).map(leaf => leaf.source_node_id))
  return {
    leaf_denominator: projected.size,
    internal_group_count: nodes.filter(node => node.structural_kind === 'branch' && !projected.has(node.node_id)).length,
    branch_preservation: parentIntegrity(record.hierarchy),
    sibling_order_accuracy: siblingOrder(record.hierarchy),
    section_placement_accuracy: sectionPlacement(record),
    hierarchy_digest_match: record.hierarchy?.digest === record.coverage?.hierarchy_digest,
  }
}

export function validateHierarchyCase(record, definition, glossaryDigest) {
  const metrics = computeHierarchyMetrics(record)
  const hierarchyLeaves = effectiveLeafIds(record.hierarchy)
  const projectedLeaves = new Set((record.coverage?.leaves ?? []).map(leaf => leaf.source_node_id).filter(Boolean))
  const sameLeaves = hierarchyLeaves.size === projectedLeaves.size && [...hierarchyLeaves].every(id => projectedLeaves.has(id))
  const glossaryDigests = [record.hierarchy?.glossary_snapshot_digest, record.coverage?.glossary_snapshot_digest, record.glossaryExpansions?.glossary_snapshot_digest]
  return [
    record.source?.source_kind === 'xmindmark' ? null : 'source-not-xmind',
    record.hierarchy?.schema_version === 2 ? null : 'hierarchy-v2-required',
    metrics.hierarchy_digest_match ? null : 'hierarchy-digest-drift',
    record.hierarchy?.roots?.length === definition.roots ? null : 'root-count-drift',
    metrics.leaf_denominator === definition.leaves ? null : 'leaf-count-drift',
    sameLeaves ? null : 'leaf-projection-drift',
    glossaryDigests.every(digest => digest === glossaryDigest) ? null : 'glossary-snapshot-stale',
    metrics.branch_preservation === 1 ? null : 'branch-preservation-drift',
    metrics.sibling_order_accuracy === 1 ? null : 'sibling-order-drift',
  ].filter(Boolean)
}

const obligationId = (leafId) => `O-${String(leafId).toUpperCase()}`

export function buildCoverageObligations(leaves, statements = {}, idFor = obligationId) {
  return (leaves || []).map((leaf, index) => ({
    obligation_id: idFor(leaf.id, index),
    source_leaf_id: leaf.id,
    source_path: leaf.path,
    statement: statements[leaf.id] || leaf.text,
    ...(leaf.iterates?.length ? { iterates: leaf.iterates } : {}),
  }))
}

export const gateResult = (commit, tree, schemaVersion, extra = {}) => ({
  schemaVersion,
  candidateCommit: commit,
  candidateTree: tree,
  status: 'green',
  residualFindingCount: 0,
  metrics: {},
  ...extra,
})

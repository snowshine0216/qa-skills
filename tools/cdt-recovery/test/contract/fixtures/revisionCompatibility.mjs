export function currentRevisionIssues(currentRevision, frozenStageRevision) {
  if (!Number.isInteger(currentRevision)) return ['current contract revision is not an integer']
  return currentRevision >= frozenStageRevision
    ? [] : ['current contract revision is below frozen stage revision']
}

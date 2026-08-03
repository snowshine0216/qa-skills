export function buildLineageIndex({ snapshotId, proposals, catalogEntries = [] }) {
  const proposalEdges = proposals.flatMap(proposal => [
    { from: proposal.source.artifact_id, to: proposal.proposal_id, relation: 'proposes' },
    ...([proposal.disposition?.match].filter(Boolean).map(target => ({
      from: proposal.proposal_id, to: target, relation: proposal.disposition.kind,
    }))),
  ])
  const liveEdges = catalogEntries.flatMap(entry => (entry.source_artifacts ?? []).map(source => ({
    from: source, to: `live:${entry.body_path}`, relation: 'publishes',
  })))
  const edges = [...proposalEdges, ...liveEdges]
    .sort((left, right) => `${left.from}:${left.to}`.localeCompare(`${right.from}:${right.to}`))
  return { schema_version: 1, source_snapshot: snapshotId, edges }
}

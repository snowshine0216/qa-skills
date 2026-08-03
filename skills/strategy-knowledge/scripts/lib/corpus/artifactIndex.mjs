const stableSort = rows => [...rows].sort((left, right) => left.artifact_id.localeCompare(right.artifact_id))

const pageArtifacts = (sourceId, snapshotId, contexts) => contexts.map(({ page, classification, knowledge_disposition }) => ({
  artifact_id: `${sourceId}:page:${page.page_id}@v${page.version}`, kind: 'source-page',
  status: page.status, page_id: String(page.page_id), version: page.version,
  classification: classification.class, knowledge_disposition, source_snapshot: snapshotId,
  path: page.body_path ?? null,
}))

const attachmentArtifacts = (snapshotId, contexts) => contexts.flatMap(({ page, ingestRecords }) => ingestRecords.map(record => ({
  artifact_id: record.artifact_id, kind: 'source-attachment', status: record.status,
  page_id: String(page.page_id), attachment_kind: record.kind,
  path: record.output_path ?? null, source_snapshot: snapshotId,
})))

const proposalArtifacts = (snapshotId, proposals) => proposals.map(proposal => ({
  artifact_id: proposal.proposal_id, kind: 'staging-proposal', status: proposal.knowledge_disposition,
  page_id: String(proposal.source.page_id), path: `staging/${proposal.proposal_id.slice('proposal:'.length)}.json`,
  semantic_digest: proposal.semantic_digest, source_snapshot: snapshotId,
}))

const liveArtifacts = entries => entries.map(entry => ({
  artifact_id: `live:${entry.body_path}`, kind: 'live-article', status: entry.status,
  path: entry.body_path, source_artifacts: entry.source_artifacts ?? [],
  source_snapshot: entry.source_snapshot ?? null,
}))

const goldenArtifacts = entries => entries.map(entry => ({
  artifact_id: entry.artifact_id, kind: 'golden-case', status: entry.status,
  path: entry.path, source_snapshot: entry.source_snapshot ?? null,
}))

export function buildArtifactIndex({
  sourceId, snapshotId, pageContexts, proposals, catalogEntries = [], goldenEntries = [],
}) {
  const pages = pageArtifacts(sourceId, snapshotId, pageContexts)
  const attachments = attachmentArtifacts(snapshotId, pageContexts)
  const staged = proposalArtifacts(snapshotId, proposals)
  const live = liveArtifacts(catalogEntries)
  const golden = goldenArtifacts(goldenEntries)
  return {
    schema_version: 1,
    source_snapshot: snapshotId,
    artifacts: stableSort([...pages, ...attachments, ...staged, ...live, ...golden]),
  }
}

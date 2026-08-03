import { describe, expect, it } from 'vitest'
import { buildArtifactIndex } from '../../lib/corpus/artifactIndex.mjs'
import { buildLineageIndex } from '../../lib/corpus/lineageIndex.mjs'

describe('multi-class artifact and lineage indexes', () => {
  it('indexes source, staging, live, and golden records with stable lineage', () => {
    const pageContexts = [{
      page: { page_id: '1', version: 1, status: 'mirrored', body_path: 'page.md' },
      classification: { class: 'feature-qa-summary' }, knowledge_disposition: 'staged', ingestRecords: [],
    }]
    const proposals = [{
      proposal_id: 'proposal:p', semantic_digest: 'sha256:p', knowledge_disposition: 'staged',
      source: { artifact_id: 'source:page:1@v1', page_id: '1' }, disposition: { kind: 'new' },
    }]
    const catalogEntries = [{ body_path: 'domain/live.md', status: 'reviewed', source_artifacts: ['source:page:1@v1'] }]
    const goldenEntries = [{ artifact_id: 'golden:case:1', path: 'golden/1/case.json', status: 'approved' }]

    const artifacts = buildArtifactIndex({ sourceId: 'source', snapshotId: 'sha256:s', pageContexts, proposals, catalogEntries, goldenEntries })
    const lineage = buildLineageIndex({ snapshotId: 'sha256:s', proposals, catalogEntries })

    expect(artifacts.artifacts.map(row => row.kind)).toEqual(expect.arrayContaining(['source-page', 'staging-proposal', 'live-article', 'golden-case']))
    expect(lineage.edges).toContainEqual({ from: 'source:page:1@v1', to: 'live:domain/live.md', relation: 'publishes' })
  })
})

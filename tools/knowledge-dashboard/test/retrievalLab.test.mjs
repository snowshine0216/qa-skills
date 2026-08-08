import { describe, expect, it } from 'vitest'
import { projectInventory } from '../lib/projectedInventory.mjs'
import { rankInventory, retrieveInventory } from '../lib/retrievalLab.mjs'

const records = [
  { artifact_id: 'domain:session-filtering', title: 'Session-aware filtering', source: 'knowledge/domain/session-aware-filtering.md', category: 'domain', status: 'published', searchable: true, governable: false, tags: ['session', 'filter'], content: 'Keep selected filters stable after a session timeout.', digest: `sha256:${'a'.repeat(64)}` },
  { artifact_id: 'xf:error-dismiss', title: 'Dismissible error recovery', source: 'knowledge/cross-functional/error-dismiss.md', category: 'cross-functional', status: 'published', searchable: true, governable: false, tags: ['error', 'retry'], content: 'Dismiss a recoverable error and retry from a clean state.', digest: `sha256:${'b'.repeat(64)}` },
  { artifact_id: 'draft:retry', title: 'Draft retry guidance', category: 'domain', status: 'draft', searchable: true, governable: true, content: 'retry from a draft', digest: `sha256:${'1'.repeat(64)}` },
  { artifact_id: 'proposal:upload', title: 'Upload recovery proposal', category: 'domain', status: 'needs-review', searchable: false, governable: true, content: 'retry upload', digest: `sha256:${'c'.repeat(64)}` },
  { artifact_id: 'operational:sync', title: 'Sync recovery', category: 'operational', status: 'needs-update', searchable: false, governable: true, content: 'retry sync', digest: `sha256:${'d'.repeat(64)}` },
  { artifact_id: 'domain:rejected', title: 'Rejected retry', category: 'domain', status: 'rejected', searchable: false, governable: false, content: 'retry', digest: `sha256:${'e'.repeat(64)}` },
  { artifact_id: 'system:manifest', title: 'Retry manifest', category: 'system', status: 'current', searchable: false, governable: false, content: 'retry', digest: `sha256:${'f'.repeat(64)}` },
]

describe('arbitrary inventory retrieval', () => {
  it('excludes matching projected changes and rejections without suppressing a new draft', async () => {
    const source = [
      { artifact_id: 'draft:current', digest: 'sha256:new', category: 'domain', status: 'draft' },
      { artifact_id: 'draft:changes', digest: 'sha256:changes', category: 'domain', status: 'draft' },
      { artifact_id: 'draft:rejected', digest: 'sha256:rejected', category: 'domain', status: 'draft' },
    ]
    const inventory = projectInventory(source, [
      { artifact_id: 'draft:current', artifact_digest: 'sha256:old', projected_status: 'rejected' },
      { artifact_id: 'draft:changes', artifact_digest: 'sha256:changes', projected_status: 'changes-requested' },
      { artifact_id: 'draft:rejected', artifact_digest: 'sha256:rejected', projected_status: 'rejected' },
    ])
    const artifactReader = {
      inventoryPreview: async artifact_id => ({
        artifact_id, title: artifact_id, category: 'domain', status: 'draft', content: 'projected retrieval marker',
      }),
    }

    const result = await retrieveInventory({ artifactReader, inventory, query: 'projected marker' })

    expect(result.results).toEqual([expect.objectContaining({
      artifact_id: 'draft:current', status: 'draft', searchable: true,
    })])
  })

  it('fails with artifact context when an eligible preview cannot be read', async () => {
    const failure = new SyntaxError('Unexpected token in artifact body')
    const artifactReader = {
      inventory: async () => [{
        artifact_id: 'draft:corrupt', category: 'domain', status: 'draft', searchable: true,
      }],
      inventoryPreview: async () => { throw failure },
    }

    await expect(retrieveInventory({ artifactReader, query: 'corrupt' })).rejects.toMatchObject({
      code: 'ARTIFACT_PREVIEW_FAILED',
      artifact_id: 'draft:corrupt',
      cause: failure,
      message: expect.stringMatching(/retrieval.*draft:corrupt.*Unexpected token/i),
    })
  })

  it('tokenizes arbitrary queries and returns deterministic field explanations', () => {
    const result = rankInventory({ query: 'recoverable retry error', limit: 5, records })
    expect(result.results.map(item => item.artifact_id)).toEqual(['xf:error-dismiss', 'draft:retry', 'operational:sync'])
    expect(result.results[0]).toMatchObject({ score: expect.any(Number), matches: expect.arrayContaining([expect.objectContaining({ field: 'title', tokens: ['error'] }), expect.objectContaining({ field: 'body', tokens: expect.arrayContaining(['recoverable', 'retry', 'error']) })]) })
  })

  it('sorts equal scores by stable artifact ID', () => {
    const equal = records.slice(0, 2).map(item => ({ ...item, title: 'Stable match', content: 'stable' }))
    expect(rankInventory({ query: 'stable', limit: 5, records: equal }).results.map(item => item.artifact_id)).toEqual(['domain:session-filtering', 'xf:error-dismiss'])
  })

  it('includes normalized authored drafts but excludes system and rejected records', () => {
    const result = rankInventory({ query: 'retry', limit: 20, records })
    expect(result.results.map(item => item.artifact_id)).toEqual(['draft:retry', 'xf:error-dismiss', 'operational:sync'])
  })

  it('derives retrieval eligibility from final Draft and Published status', () => {
    const unsafe = [{ ...records[0], searchable: false }, { ...records[0], artifact_id: 'draft', status: 'draft', searchable: false }]
    expect(rankInventory({ query: 'session', limit: 5, records: unsafe }).results.map(item => item.artifact_id)).toEqual(['domain:session-filtering', 'draft'])
  })

  it('retrieves Draft and Published while excluding every other visible status', () => {
    const statuses = ['draft', 'published', 'needs-review', 'needs-process', 'changes-requested', 'processed', 'rejected']
    const candidates = statuses.map(status => ({ artifact_id: `status:${status}`, title: 'status contract', category: 'domain', status, searchable: ['draft', 'published'].includes(status), content: 'eligible marker' }))
    expect(rankInventory({ query: 'eligible', limit: 20, records: candidates }).results.map(item => item.artifact_id).sort()).toEqual(['status:draft', 'status:published'])
  })

  it('excludes raw current and unknown source statuses even when searchable is stale', () => {
    const candidates = [
      { artifact_id: 'system:current', title: 'closed boundary', category: 'system', status: 'current', searchable: true },
      { artifact_id: 'domain:future', title: 'closed boundary', category: 'domain', status: 'future-status', searchable: true },
    ]

    expect(rankInventory({ query: 'closed', limit: 20, records: candidates }).results).toEqual([])
  })

  it.each([
    [{ query: '  ', limit: 5 }, /query is required/i],
    [{ query: 'retry', limit: 0 }, /limit/i],
    [{ query: 'retry', limit: 21 }, /limit/i],
    [{ query: 'retry', limit: 1.5 }, /limit/i],
  ])('rejects invalid query or limit bounds', (input, message) => {
    expect(() => rankInventory({ ...input, records })).toThrow(message)
  })
})

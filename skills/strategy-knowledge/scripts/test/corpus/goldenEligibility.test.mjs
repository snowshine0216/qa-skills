import { describe, expect, it } from 'vitest'
import { classifyGoldenEligibility } from '../../lib/corpus/goldenEligibility.mjs'

const xmind = id => ({ attachment_id: id, attachment_version: 1, title: `${id}.xmind`, media_type: 'application/x-xmind', content_sha256: `source-${id}` })
const converted = id => ({ attachment_id: id, attachment_version: 1, kind: 'xmind', status: 'converted', output_path: `${id}/xmindmark.md`, hashes: { source_sha256: `source-${id}`, derived_sha256: `derived-${id}` } })

describe('XMind-only golden eligibility', () => {
  it('marks pages without XMind as an explicit skip instead of a candidate', () => {
    const result = classifyGoldenEligibility({
      page: { page_id: '1', attachments: [{ attachment_id: 'image', media_type: 'image/png' }] },
      ingestRecords: [],
    })
    expect(result).toEqual({ status: 'skipped', skip_reason: 'no-xmind-source', usable_roots: 0, xmind_roots: 0, blockers: [] })
  })

  it('requires every XMind root to have complete converted lineage', () => {
    expect(classifyGoldenEligibility({ page: { page_id: '1', attachments: [xmind('a')] }, ingestRecords: [converted('a')] }))
      .toMatchObject({ status: 'candidate', usable_roots: 1, xmind_roots: 1, blockers: [] })
    expect(classifyGoldenEligibility({
      page: { page_id: '1', attachments: [xmind('a'), xmind('b')] },
      ingestRecords: [converted('a'), { ...converted('b'), status: 'failed' }],
    })).toMatchObject({ status: 'skipped', skip_reason: 'xmind-unresolved', usable_roots: 1, xmind_roots: 2 })
    expect(classifyGoldenEligibility({
      page: { page_id: '1', attachments: [xmind('a')] },
      ingestRecords: [{ ...converted('a'), hashes: { source_sha256: 'source-a' } }],
    }).blockers).toContainEqual(expect.objectContaining({ attachment_id: 'a', code: 'incomplete-lineage' }))
  })
})

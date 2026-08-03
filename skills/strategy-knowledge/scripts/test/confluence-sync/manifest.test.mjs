import { describe, expect, it } from 'vitest'
import { buildSourceManifest, computeManifestDelta, renderDeltaMarkdown } from '../../lib/confluence-sync/manifest.mjs'

const page = (pageId, version, status = 'mirrored') => ({
  page_id: pageId,
  version,
  status,
  title: `Page ${pageId}`,
  body_sha256: `${pageId}-${version}`,
  attachments: [],
})

describe('source manifest', () => {
  it('is byte-deterministic regardless of worker completion order', () => {
    const first = buildSourceManifest({ sourceId: 'fixture', release: '26.08', pages: [page('2', 1), page('1', 1)] })
    const second = buildSourceManifest({ sourceId: 'fixture', release: '26.08', pages: [page('1', 1), page('2', 1)] })

    expect(first).toEqual(second)
    expect(first.snapshot_id).toMatch(/^sha256:[a-f0-9]{64}$/)
    expect(first.pages.map(row => row.page_id)).toEqual(['1', '2'])
  })

  it('reports new, changed, unchanged, failed, and tombstoned pages', () => {
    const previous = buildSourceManifest({ sourceId: 'fixture', release: '26.08', pages: [page('1', 1), page('2', 1), page('5', 1)] })
    const next = buildSourceManifest({
      sourceId: 'fixture',
      release: '26.08',
      pages: [page('1', 1), page('2', 2), page('3', 1), page('4', 1, 'failed')],
      tombstones: [{ page_id: '5', title: 'Page 5', reason: 'missing-or-restricted' }],
    })
    const delta = computeManifestDelta(previous, next)

    expect(delta.counts).toEqual({ new: 1, changed: 1, unchanged: 1, failed: 1, tombstoned: 1 })
    expect(renderDeltaMarkdown(delta)).toContain('Changed (1)')
    expect(renderDeltaMarkdown(delta)).toContain('Page 2')
  })
})

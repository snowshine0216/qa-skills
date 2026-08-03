import { describe, expect, it, vi } from 'vitest'
import { collectPaginated, discoverReleasePages } from '../../lib/confluence-sync/discovery.mjs'

const source = {
  id: 'fixture-source',
  release_folder_pattern: '^(\\d{2})[._](\\d{2})$',
  feature_page_pattern: '^([A-Za-z][A-Za-z0-9]*-\\d+)',
  exclude_page_ids: ['299'],
}

const pages = [
  { id: '200', title: '26.08', parent_id: '100', version: 2 },
  { id: '201', title: 'BCIN-7289 QA Summary', parent_id: '200', version: 4, body_kind: 'xmind' },
  { id: '202', title: 'BCIN-8194 Summary Only', parent_id: '200', version: 3, body_kind: 'summary' },
  { id: '203', title: 'Release notes', parent_id: '200', version: 1, body_kind: 'sparse' },
  { id: '204', title: 'BCED-999 Restricted', parent_id: '200', restricted: true },
  { id: '299', title: 'BCIN-000 Excluded', parent_id: '200', version: 1 },
]

describe('discoverReleasePages', () => {
  it('freezes every release child with feature, summary, sparse, restricted, and excluded dispositions', () => {
    const result = discoverReleasePages({ pages, source, release: '26.08' })

    expect(result.release_page).toMatchObject({ page_id: '200', title: '26.08' })
    expect(result.records.map(record => [record.page_id, record.feature_key, record.discovery_status])).toEqual([
      ['201', 'BCIN-7289', 'eligible'],
      ['202', 'BCIN-8194', 'eligible'],
      ['203', null, 'non-feature'],
      ['204', 'BCED-999', 'restricted'],
      ['299', 'BCIN-000', 'excluded'],
    ])
    expect(result.frozen_discovered_count).toBe(5)
  })

  it('uses page ID as identity across a move or rename and tombstones missing prior IDs', () => {
    const previousManifest = {
      pages: [
        { page_id: '201', title: 'Old title', version: 3 },
        { page_id: '205', title: 'BCIN-OLD', version: 1 },
      ],
    }
    const result = discoverReleasePages({ pages, source, release: '26.08', previousManifest })

    expect(result.records.find(record => record.page_id === '201')).toMatchObject({
      title: 'BCIN-7289 QA Summary',
      previous_title: 'Old title',
      moved_or_renamed: true,
    })
    expect(result.tombstones).toEqual([{ page_id: '205', title: 'BCIN-OLD', reason: 'missing-or-restricted' }])
  })

  it('collects every pagination page and rejects a repeated cursor', async () => {
    const fetchPage = vi.fn(async start => start === 0
      ? { rows: [{ id: '1' }], nextStart: 1 }
      : { rows: [{ id: '2' }], nextStart: null })

    await expect(collectPaginated(fetchPage)).resolves.toEqual([{ id: '1' }, { id: '2' }])
    await expect(collectPaginated(async () => ({ rows: [], nextStart: 0 }))).rejects.toThrow('repeated cursor')
  })
})

import { describe, expect, it } from 'vitest'
import { inventoryCounts, normalizeInventory, selectInventory, visibleStatus, visibleStatusCounts } from '../lib/knowledgeInventory.mjs'

const records = [
  { artifact_id: 'save-as-state', title: 'Save As preserves execution and panel layout', kind: 'live-article', path: 'domain/save-as-state.md', status: 'published', source: 'BCIN-8324', updated_at: '2026-08-04T15:40:00Z', tags: ['save-as'] },
  { artifact_id: 'advanced-sort', title: 'Column-axis metric sorting in Advanced Sort', kind: 'staging-proposal', path: 'domain/advanced-sort.md', status: 'staged', source: 'BCIN-8337', updated_at: '2026-08-04T14:18:00Z', tags: ['sorting'] },
  { artifact_id: 'error-dismiss', title: 'Dismissed recoverable errors must clear loading state', kind: 'live-article', path: 'cross-functional/error-dismiss.md', status: 'reviewed', source: 'XF reservoir', updated_at: '2026-08-03T09:00:00Z' },
  { artifact_id: 'session-timeout', title: 'Session timeout recovery and relogin handling', kind: 'live-article', path: 'operational/session-timeout.md', status: 'draft', source: 'Runbook', updated_at: '2026-08-01T09:00:00Z' },
  { artifact_id: 'golden-map', title: 'BCVE-6124 Google Map coverage dataset', kind: 'golden-dataset', path: 'golden/BCVE-6124.json', status: 'staged', source: 'BCVE-6124', updated_at: '2026-08-04T13:02:00Z' },
  { artifact_id: 'snapshot-email', title: 'Snapshot subscription email-delivery facade', kind: 'live-article', path: 'domain/snapshot-email.md', status: 'rejected', source: 'BCIN-8194', updated_at: '2026-07-28T09:00:00Z' },
  { artifact_id: 'system-inventory', title: 'artifacts.json inventory registry', kind: 'system-file', path: 'inventory/artifacts.json', status: 'current', source: 'knowledge/inventory/artifacts.json', updated_at: '2026-08-04T16:24:00Z' },
  { artifact_id: 'system-sync-manifest', title: 'sync-all-a193 run manifest', kind: 'system-file', path: 'runs/sync-all-a193/manifest.json', status: 'current', source: 'knowledge/runs/sync-all-a193/manifest.json', updated_at: '2026-08-04T16:24:00Z' },
]

describe('repository knowledge inventory', () => {
  const inventory = normalizeInventory(records)

  it('classifies operator and system records without mutating indexed input', () => {
    expect(records[0]).not.toHaveProperty('category')
    expect(inventory.find(item => item.artifact_id === 'error-dismiss')).toMatchObject({ category: 'cross-functional', status: 'published', searchable: true, governable: false, feedback_allowed: true })
    expect(inventory.find(item => item.artifact_id === 'advanced-sort')).toMatchObject({ category: 'domain', status: 'needs-review', searchable: false, governable: true, feedback_allowed: true })
    expect(inventory.find(item => item.artifact_id === 'session-timeout')).toMatchObject({ status: 'draft', searchable: true, governable: true, feedback_allowed: true })
    expect(inventory.find(item => item.artifact_id === 'system-inventory')).toMatchObject({ category: 'system', status: 'current', searchable: false, governable: false, feedback_allowed: true })
  })

  it('preserves semantic titles while deriving the primary filename', () => {
    const artifact = {
      artifact_id: 'proposal:one', title: 'Semantic title', kind: 'staging-proposal',
      source_path: 'knowledge/staging/2dad.json', path: 'ignored.md',
    }

    expect(normalizeInventory([artifact])[0]).toMatchObject({
      title: 'Semantic title', file_name: '2dad.json',
    })
    expect(artifact).toEqual({
      artifact_id: 'proposal:one', title: 'Semantic title', kind: 'staging-proposal',
      source_path: 'knowledge/staging/2dad.json', path: 'ignored.md',
    })
  })

  it('matches an inventory filename that differs from its semantic title', () => {
    const inventory = normalizeInventory([{
      artifact_id: 'proposal:one', title: 'Semantic title', kind: 'staging-proposal', source_path: 'staging/2dad.json', path: 'ignored.md',
    }])

    expect(selectInventory(inventory, { query: '2dad.json', status: 'all', type: 'all', sort: 'recent', includeSystem: false }).items)
      .toHaveLength(1)
  })

  it('matches the exact source path retained by normalized inventory records', () => {
    const inventory = normalizeInventory([{
      artifact_id: 'proposal:path', title: 'Semantic title', kind: 'staging-proposal',
      source_path: 'staging/exact-normalized-path.json', path: 'ignored.md',
    }])

    expect(selectInventory(inventory, { query: 'staging/exact-normalized-path.json', status: 'all', type: 'all', sort: 'recent', includeSystem: false }).items)
      .toHaveLength(1)
  })

  it('sorts filename selections by filename and stable ID', () => {
    const inventory = normalizeInventory([
      { artifact_id: 'proposal:b', title: 'Alpha semantic', kind: 'staging-proposal', path: 'staging/2dad.json' },
      { artifact_id: 'proposal:a', title: 'Zulu semantic', kind: 'staging-proposal', path: 'staging/2dad.json' },
      { artifact_id: 'proposal:c', title: 'Earlier semantic', kind: 'staging-proposal', path: 'staging/1abc.json' },
    ])

    expect(selectInventory(inventory, { query: '', status: 'all', type: 'all', sort: 'title', includeSystem: false }).items.map(item => item.artifact_id))
      .toEqual(['proposal:c', 'proposal:a', 'proposal:b'])
  })

  it('counts draft records under All without inventing a rejected filter', () => {
    expect(inventoryCounts(inventory)).toEqual({ operator: 6, needsReview: 2, draft: 1, processed: 0, rejected: 1, system: 2 })
    expect(selectInventory(inventory, { query: '', status: 'all', type: 'all', sort: 'recent', includeSystem: false, selectedArtifactId: null }).items).toHaveLength(6)
  })

  it('exposes exactly Published and Draft operator records for retrieval', () => {
    expect(inventory.filter(item => item.searchable).map(item => item.artifact_id)).toEqual(['save-as-state', 'error-dismiss', 'session-timeout'])
  })

  it('counts all seven visible statuses and never exposes Reviewed', () => {
    const statuses = normalizeInventory(['draft', 'needs-review', 'needs-process', 'changes-requested', 'published', 'processed', 'rejected'].map((status, index) => ({ artifact_id: `status:${index}`, kind: 'live-article', status })))
    expect(visibleStatusCounts(statuses)).toEqual({ draft: 1, 'needs-review': 1, 'needs-process': 1, 'changes-requested': 1, published: 1, processed: 1, rejected: 1 })
    expect(visibleStatus({ status: 'reviewed' })).toBe('published')
  })

  it('searches title, source, feature ID, and tag deterministically', () => {
    for (const query of ['Advanced Sort', 'BCIN-8337', 'sorting']) {
      expect(selectInventory(inventory, { query, status: 'all', type: 'all', sort: 'recent', includeSystem: false }).items.map(item => item.artifact_id)).toEqual(['advanced-sort'])
    }
  })

  it('filters every accepted status and type and pins included system files', () => {
    const selected = state => selectInventory(inventory, { query: '', sort: 'recent', includeSystem: false, ...state }).items.map(item => item.artifact_id)
    expect(selected({ status: 'needs-review', type: 'all' })).toEqual(['advanced-sort', 'golden-map'])
    expect(selected({ status: 'draft', type: 'all' })).toEqual(['session-timeout'])
    expect(selected({ status: 'published', type: 'all' })).toEqual(['save-as-state', 'error-dismiss'])
    expect(selected({ status: 'all', type: 'cross-functional' })).toEqual(['error-dismiss'])
    const withSystem = selectInventory(inventory, { query: '', status: 'all', type: 'all', sort: 'recent', includeSystem: true }).items
    expect(withSystem.slice(0, 2).map(item => item.kind)).toEqual(['system-file', 'system-file'])
  })

  it('sorts draft-filtered records deterministically by status sort', () => {
    const draftInventory = normalizeInventory([
      ...records,
      { artifact_id: 'accessibility-draft', title: 'Accessibility review notes', kind: 'live-article', status: 'draft' },
    ])
    const state = { query: '', status: 'draft', type: 'all', sort: 'status', includeSystem: false, selectedArtifactId: null }

    expect(selectInventory(draftInventory, state).items.map(item => item.artifact_id)).toEqual(['accessibility-draft', 'session-timeout'])
  })

  it('preserves a legacy raw status while displaying it as a non-searchable draft', () => {
    const legacyRecord = { artifact_id: 'legacy-draft', kind: 'staging-proposal', status: 'needs-update' }

    expect(normalizeInventory([legacyRecord])).toEqual([expect.objectContaining({ status: 'draft', searchable: true, feedback_allowed: true })])
    expect(legacyRecord).toEqual({ artifact_id: 'legacy-draft', kind: 'staging-proposal', status: 'needs-update' })
  })

  it('keeps feedback eligible for rejected, current, unknown, and missing statuses', () => {
    const recordsWithUnrecognizedStatuses = normalizeInventory([
      { artifact_id: 'rejected', kind: 'live-article', status: 'rejected' },
      { artifact_id: 'current', kind: 'live-article', status: 'current' },
      { artifact_id: 'unknown', kind: 'live-article', status: 'unexpected-status' },
      { artifact_id: 'missing', kind: 'live-article' },
    ])

    expect(recordsWithUnrecognizedStatuses.map(item => item.feedback_allowed)).toEqual([true, true, true, true])
  })

  it('normalizes empty status text to draft while preserving unknown non-empty text verbatim', () => {
    const normalized = normalizeInventory([
      { artifact_id: 'empty', kind: 'live-article', status: '' },
      { artifact_id: 'whitespace', kind: 'live-article', status: ' \t\n ' },
      { artifact_id: 'unknown', kind: 'live-article', status: ' future-state ' },
    ])

    expect(normalized.map(item => item.status)).toEqual(['draft', 'draft', ' future-state '])
    expect(normalized.map(item => item.searchable)).toEqual([true, true, false])
  })

  it('sorts predictably and preserves only a still-visible explicit selection', () => {
    const byTitle = selectInventory(inventory, { query: '', status: 'all', type: 'all', sort: 'title', includeSystem: false, selectedArtifactId: 'advanced-sort' })
    expect(byTitle.items.map(item => item.file_name)).toEqual([...byTitle.items.map(item => item.file_name)].sort((a, b) => a.localeCompare(b)))
    expect(byTitle.selectedArtifactId).toBe('advanced-sort')
    const hidden = selectInventory(inventory, { query: '', status: 'processed', type: 'all', sort: 'status', includeSystem: false, selectedArtifactId: 'advanced-sort' })
    expect(hidden.selectedArtifactId).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { collectSources } from '../../lib/evidence/collect.mjs'

describe('collectSources', () => {
  it('EVD-02 collects portal markdown without mutating the complaint', async () => {
    const complaint = Object.freeze({
      key: 'BCIN-1',
      featureKey: 'BCIN-1',
      planLinks: Object.freeze(['http://127.0.0.1:4173/view?key=BCIN-1']),
    })
    const collected = await collectSources({
      complaint,
      cutoffAt: '2026-01-15T00:00:00.000Z',
      limits: { maxKeys: 20, maxRuns: 50, maxFolders: 48 },
      now: '2026-09-01T00:00:00.000Z',
      keys: ['BCIN-1'],
      expansion: { scope: 'exact-key', complete: true, nextLookup: null },
      deps: {
        config: { portal: { allowedOrigins: ['http://127.0.0.1:4173'] } },
        fetch: async (url, init = {}) => {
          if ((init.method ?? 'GET') !== 'GET') throw new Error('non-GET')
          expect(String(url)).toBe('http://127.0.0.1:4173/api/plan?key=BCIN-1')
          return { ok: true, status: 200, text: async () => '# QA Plan\n' }
        },
      },
    })
    expect(collected.portal[0].identity.kind).toBe('portal')
    expect(complaint.planLinks).toEqual(['http://127.0.0.1:4173/view?key=BCIN-1'])
  })

  it('old page creation does not date current version', async () => {
    const v3Body = '<table><tbody><tr><th>ID</th><th>Assertion</th><th>Expected result</th></tr>'
      + '<tr><td>CHK-1</td><td>Open report</td><td>Grid renders</td></tr></tbody></table>'
    const v3Created = '2025-06-15T00:00:00.000Z'
    const pageCreated = '2024-02-01T00:00:00.000Z'
    const gets = []
    const collected = await collectSources({
      complaint: {
        key: 'BCDA-9507',
        sourceKind: 'defect',
        sourceId: 'DE332316',
        confluence: { indexPageId: 'index', targetFolder: '25.08' },
      },
      cutoffAt: '2025-12-15T00:00:00.000Z',
      limits: { maxKeys: 20, maxRuns: 50, maxFolders: 12 },
      now: '2026-09-01T00:00:00.000Z',
      keys: ['DE332316'],
      expansion: { scope: 'exact-key', complete: true, nextLookup: null },
      deps: {
        listChildren: async ({ pageId }) => (
          pageId === 'index'
            ? { rows: [{ id: 'folder-25.08', title: '25.08' }], nextStart: null }
            : {
              rows: [{
                id: 'page-1', title: 'QA Plan', version: 9,
                createdAt: pageCreated, updatedAt: '2026-08-01T00:00:00.000Z',
              }],
              nextStart: null,
            }
        ),
        listPageVersions: async () => ({
          versions: [
            { number: 9, createdAt: '2026-08-01T00:00:00.000Z' },
            { number: 3, createdAt: v3Created },
          ],
          requestCount: 1,
        }),
        getPageVersionContent: async ({ pageId, version }) => {
          gets.push({ pageId, version })
          return {
            status: 'captured', requestedVersion: 3, resolvedVersion: 3,
            pageCreatedAt: pageCreated, versionAvailableAt: v3Created,
            body: { format: 'confluence-storage', text: v3Body },
          }
        },
      },
    })
    const source = (collected.historicalSources ?? collected.sources)
      .find((row) => row.identity?.id === 'page-1')
    expect(gets).toEqual([{ pageId: 'page-1', version: 3 }])
    expect(source.identity.availableAt).toBe(v3Created)
    expect(source.identity.availableAt).not.toBe(pageCreated)
    expect(source.provenance.pageCreatedAt).toBe(pageCreated)
    expect(source.content.assertions).toEqual([expect.objectContaining({
      assertionId: 'CHK-1', expectedResult: 'Grid renders',
    })])
  })

  it('Confluence page discovery alone yields no planned assertions', async () => {
    const collected = await collectSources({
      complaint: {
        key: 'BCIN-1',
        featureKey: 'BCIN-1',
        confluence: { indexPageId: 'index', targetFolder: '25.08' },
      },
      cutoffAt: '2025-12-15T00:00:00.000Z',
      limits: { maxKeys: 20, maxRuns: 50, maxFolders: 12 },
      now: '2026-09-01T00:00:00.000Z',
      keys: ['BCIN-1'],
      expansion: { scope: 'exact-key', complete: true, nextLookup: null },
      deps: {
        listChildren: async ({ pageId }) => (
          pageId === 'index'
            ? { rows: [{ id: 'folder-25.08', title: '25.08' }], nextStart: null }
            : {
              rows: [{
                id: 'page-meta', title: 'QA Plan', version: 9, excerpt: 'Open report',
                createdAt: '2024-02-01T00:00:00.000Z',
              }],
              nextStart: null,
            }
        ),
      },
    })
    const source = (collected.historicalSources ?? collected.sources)
      .find((row) => row.identity?.id === 'page-meta' || row.identity?.id === 'index')
    expect(source).toBeTruthy()
    expect(source.content?.assertions ?? []).toEqual([])
    expect(source.acquisitionStatus ?? source.completeness?.status).not.toBe('captured')
    expect(collected.historicalSources?.some((row) => (row.content?.assertions ?? []).length > 0) ?? false)
      .toBe(false)
  })

  it('source defect and other-change can discover tests', async () => {
    const markdown = [
      '| ID | Assertion | Expected result |',
      '| --- | --- | --- |',
      '| CHK-4 | Filter chip | Chip applies |',
    ].join('\n')
    const fetch = async (url) => {
      expect(String(url)).toBe('https://qa.example/api/plan?key=DE332316')
      return { ok: true, status: 200, text: async () => markdown }
    }
    const deps = {
      config: { portal: { allowedOrigins: ['https://qa.example'] } },
      fetch,
    }
    const base = {
      cutoffAt: '2025-12-15T00:00:00.000Z',
      limits: { maxKeys: 20, maxRuns: 50, maxFolders: 12 },
      now: '2026-09-01T00:00:00.000Z',
      expansion: { scope: 'exact-key', complete: true, nextLookup: null },
    }
    const link = Object.freeze({
      href: 'https://qa.example/view?key=DE332316',
      provenance: Object.freeze({ commentId: '101', locator: 'comment:101' }),
    })
    const defect = await collectSources({
      ...base,
      keys: ['DE332316'],
      complaint: {
        key: 'BCDA-9507', featureKey: null, sourceKind: 'defect', sourceId: 'DE332316',
        planLinks: [link],
      },
      deps,
    })
    const other = await collectSources({
      ...base,
      keys: ['NDE-iframe'],
      complaint: {
        key: 'BCIN-6936',
        featureKey: null,
        sourceKind: 'other',
        sourceId: 'NDE-iframe',
        planLinks: [link],
      },
      deps,
    })
    const unknown = await collectSources({
      ...base,
      keys: [],
      complaint: {
        key: 'BCDA-9507', featureKey: null, sourceKind: null, sourceId: null, planLinks: [link],
      },
      deps,
    })
    expect(defect.historicalSources?.[0]?.sourceKind ?? defect.sources[0].sourceKind).toBe('defect')
    expect(defect.sources.some((row) => row.identity?.kind === 'feature')).toBe(false)
    expect(other.historicalSources?.[0]?.sourceKind ?? other.sources[0].sourceKind).toBe('other')
    const discovered = (defect.historicalSources ?? defect.sources)
      .flatMap((row) => row.content?.assertions ?? row.scenarios ?? [])
    expect(discovered.some((row) => row.assertionId === 'CHK-4' || row.id === 'CHK-4')).toBe(true)
    expect(unknown.sources.some((row) => row.identity?.kind === 'feature')).toBe(false)
    expect(unknown.historicalSources?.[0]?.sourceKind ?? null).not.toBe('feature')
  })
})

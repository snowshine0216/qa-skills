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
})

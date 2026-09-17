import { describe, expect, it } from 'vitest'
import { discoverHistoricalFolder, parseMonthFolder } from '../../lib/evidence/confluence.mjs'

const monthId = (token) => `folder-${token}`

function monthFoldersFromNewest(newest, oldest) {
  const folders = []
  let year = Number(newest.slice(0, 2))
  let month = Number(newest.slice(3, 5))
  const endYear = Number(oldest.slice(0, 2))
  const endMonth = Number(oldest.slice(3, 5))
  while (year > endYear || (year === endYear && month >= endMonth)) {
    const token = `${String(year).padStart(2, '0')}.${String(month).padStart(2, '0')}`
    folders.push({ id: monthId(token), title: token })
    month -= 1
    if (month === 0) {
      month = 12
      year -= 1
    }
  }
  return folders
}

describe('confluence historical folders', () => {
  it('parses YY.MM folder titles', () => {
    expect(parseMonthFolder('23.04')).toEqual({ token: '23.04', recency: 2304 })
    expect(parseMonthFolder('23_04')).toEqual({ token: '23.04', recency: 2304 })
    expect(parseMonthFolder('QA Plan')).toBeNull()
  })

  it('EVD-05 plan in month folder older than 12 newest folders is found', async () => {
    const folders = monthFoldersFromNewest('25.12', '23.04')
    expect(folders.length).toBeGreaterThan(12)
    const newestTwelve = folders.slice(0, 12).map((row) => row.title)
    expect(newestTwelve).not.toContain('23.04')
    const calls = []
    const listChildren = async ({ pageId }) => {
      calls.push(pageId)
      if (pageId === 'index') return { rows: folders, nextStart: null }
      if (pageId === monthId('23.04')) {
        return {
          rows: [{ id: 'page-2304', title: 'BCIN-1 QA Plan', version: 7 }],
          nextStart: null,
        }
      }
      return { rows: [], nextStart: null }
    }
    const result = await discoverHistoricalFolder({
      listChildren,
      indexPageId: 'index',
      targetFolder: '23.04',
    })
    expect(result.status).toBe('found')
    expect(result.folder.title).toBe('23.04')
    expect(result.pages[0].id).toBe('page-2304')
    expect(result.inspected).toBe(1)
    expect(result.listingRows).toBeGreaterThan(12)
    expect(newestTwelve).not.toContain(result.folder.title)
    expect(calls).toContain(monthId('23.04'))
  })

  it('EVD-06 truncated confluence page blocks absence confidence', async () => {
    const result = await discoverHistoricalFolder({
      listChildren: async () => ({
        rows: [{ id: 'folder-25.12', title: '25.12' }],
        nextStart: null,
        truncated: true,
        serverHasMore: true,
      }),
      indexPageId: 'index',
      targetFolder: '23.04',
    })
    expect(result.completeness.status).toBe('truncated')
    expect(result.completeness.truncated).toBe(true)
    expect(result.completeness.serverHasMore).toBe(true)
    expect(result.status).not.toBe('absent')
  })

  it('exhausted search remains unknown with nextLookup when maxFolders runs out', async () => {
    const folders = monthFoldersFromNewest('25.12', '23.04')
    const result = await discoverHistoricalFolder({
      listChildren: async ({ pageId }) => (
        pageId === 'index'
          ? { rows: folders, nextStart: null }
          : { rows: [], nextStart: null }
      ),
      indexPageId: 'index',
      targetFolder: '23.04',
      budget: { maxFolders: 0 },
    })
    expect(result.status).toBe('exhausted')
    expect(result.inspected).toBe(0)
    expect(result.nextLookup).toMatch(/23\.04/)
    expect(result.completeness.status).toBe('unknown')
  })

  it('Confluence cap is not exhaustive absence', async () => {
    const result = await discoverHistoricalFolder({
      listChildren: async () => ({
        rows: [{ id: 'folder-30.07', title: '30.07' }],
        nextStart: null,
        truncated: true,
        serverHasMore: true,
      }),
      indexPageId: 'index',
      targetFolder: '25.08',
    })
    expect(result.status).toBe('truncated')
    expect(result.completeness.status).toBe('truncated')
    expect(result.completeness.serverHasMore).toBe(true)
    expect(result.nextLookup).toMatch(/25\.08/)
    expect(result.status).not.toBe('not-found')
    expect(result.status).not.toBe('absent')
    expect(JSON.stringify(result)).not.toMatch(/no-test/)
  })

  it('explicit implicated release bypasses recency-only folder traversal', async () => {
    const folders = monthFoldersFromNewest('30.07', '25.08')
    expect(folders).toHaveLength(60)
    expect(folders.slice(0, 12).map((row) => row.title)).not.toContain('25.08')
    const contentReads = []
    const result = await discoverHistoricalFolder({
      listChildren: async ({ pageId }) => {
        if (pageId === 'index') return { rows: folders, nextStart: null }
        contentReads.push(pageId)
        if (pageId === monthId('25.08')) {
          return {
            rows: [{ id: 'page-2508', title: 'QA Plan', version: 3 }],
            nextStart: null,
          }
        }
        return { rows: [{ id: `unrelated-${pageId}`, title: 'other' }], nextStart: null }
      },
      indexPageId: 'index',
      targetFolder: '25.08',
      budget: { maxFolders: 12 },
    })
    expect(result.status).toBe('found')
    expect(result.folder.title).toBe('25.08')
    expect(result.pages[0].id).toBe('page-2508')
    expect(contentReads).toEqual([monthId('25.08')])
    expect(result.contentReads ?? result.inspected).toBe(1)
    expect(result.listingRows).toBe(60)
  })

  it('repeated Confluence continuation stops with a bounded receipt', async () => {
    const starts = []
    const result = await discoverHistoricalFolder({
      listChildren: async ({ pageId, start = 0 }) => {
        starts.push({ pageId, start })
        if (starts.length > 20) throw new Error('unbounded continuation')
        return {
          rows: [{ id: 'folder-25.08', title: '25.08' }],
          nextStart: 0,
          serverHasMore: true,
        }
      },
      indexPageId: 'index',
      targetFolder: '25.08',
      budget: { maxPages: 8, maxRequests: 8 },
    })
    expect(result.status).toBe('truncated')
    expect(result.completeness.status).toBe('truncated')
    expect(result.reason ?? result.completeness.reason).toMatch(/continuation-cycle/)
    expect(result.scope?.complete ?? result.completeness.status === 'complete').toBe(false)
    expect(starts.length).toBeLessThanOrEqual(8)
    expect(result.scope?.continuation ?? result.nextLookup).toBeTruthy()
  })
})

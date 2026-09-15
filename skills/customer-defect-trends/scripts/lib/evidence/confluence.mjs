import { completeStatus, truncatedStatus, unknownStatus } from './completeness.mjs'

const MONTH_FOLDER_RE = /^\s*(\d{2})[._](\d{2})\s*$/

export function parseMonthFolder(title) {
  const match = MONTH_FOLDER_RE.exec(String(title ?? ''))
  if (!match) return null
  return { token: `${match[1]}.${match[2]}`, recency: Number(match[1] + match[2]) }
}

async function listAllChildren(listChildren, pageId, budget = {}) {
  const rows = []
  const seen = new Set()
  const maxPages = budget.maxPages ?? Number.POSITIVE_INFINITY
  const maxRequests = budget.maxRequests ?? Number.POSITIVE_INFINITY
  let start = 0
  let truncated = false
  let serverHasMore = false
  let pageCount = 0
  let requestCount = 0
  let reason = null
  for (;;) {
    if (seen.has(start)) {
      return {
        rows, truncated: true, serverHasMore: true, reason: 'continuation-cycle',
        pageCount, requestCount, continuation: { start },
      }
    }
    if (pageCount >= maxPages || requestCount >= maxRequests) {
      return {
        rows, truncated: true, serverHasMore: true,
        reason: pageCount >= maxPages ? 'max-pages' : 'max-requests',
        pageCount, requestCount, continuation: { start },
      }
    }
    seen.add(start)
    requestCount += 1
    const page = await listChildren({ pageId, start })
    pageCount += 1
    rows.push(...(page.rows ?? page.children ?? []))
    if (page.truncated) {
      truncated = true
      reason = page.capReason ?? 'client-row-cap'
    }
    if (page.serverHasMore) serverHasMore = true
    if (page.nextStart == null) break
    start = page.nextStart
  }
  return { rows, truncated, serverHasMore, reason, pageCount, requestCount, continuation: null }
}

function completenessOf({ truncated, serverHasMore, reason }) {
  if (truncated) return truncatedStatus({ capReason: 'client-row-cap', reason, serverHasMore })
  return completeStatus(reason)
}

function monthFolders(rows) {
  return rows
    .map((row) => ({ row, parsed: parseMonthFolder(row.title) }))
    .filter((entry) => entry.parsed)
    .sort((a, b) => b.parsed.recency - a.parsed.recency)
}

function folderResult({
  status, inspected, listingRows, contentReads, folder, pages, nextLookup, completeness, reason, scope,
}) {
  return {
    status, inspected, listingRows, contentReads, folder, pages, nextLookup, completeness, reason, scope,
  }
}

export async function discoverHistoricalFolder({
  listChildren, indexPageId, targetFolder, budget = {},
}) {
  const listed = await listAllChildren(listChildren, indexPageId, budget)
  const listingRows = listed.rows.length
  const emptyScope = {
    listingRows, contentReads: 0, pageCount: listed.pageCount, requestCount: listed.requestCount,
    continuation: listed.continuation, complete: false,
  }
  if (listed.reason === 'continuation-cycle') {
    return folderResult({
      status: 'truncated', inspected: 0, listingRows, contentReads: 0, folder: null, pages: [],
      nextLookup: `confluence-folder:${targetFolder}`,
      completeness: truncatedStatus({ reason: 'continuation-cycle', serverHasMore: true }),
      reason: 'continuation-cycle', scope: emptyScope,
    })
  }
  const target = monthFolders(listed.rows).find((entry) => entry.parsed.token === targetFolder)
  const listingTruncated = listed.truncated || listed.serverHasMore
  if (!target) {
    return folderResult({
      status: listingTruncated ? 'truncated' : 'not-found',
      inspected: 0, listingRows, contentReads: 0, folder: null, pages: [],
      nextLookup: listingTruncated ? `confluence-folder:${targetFolder}` : null,
      completeness: listingTruncated
        ? truncatedStatus({ reason: listed.reason ?? 'server-has-more', serverHasMore: listed.serverHasMore })
        : completenessOf({ truncated: false, serverHasMore: false, reason: 'folder-not-listed' }),
      reason: listingTruncated ? listed.reason ?? 'server-has-more' : 'folder-not-listed',
      scope: { ...emptyScope, complete: !listingTruncated },
    })
  }
  if ((budget.maxFolders ?? Number.POSITIVE_INFINITY) < 1) {
    return folderResult({
      status: 'exhausted', inspected: 0, listingRows, contentReads: 0, folder: null, pages: [],
      nextLookup: `confluence-folder:${targetFolder}`,
      completeness: unknownStatus('maxFolders'), reason: 'max-folders',
      scope: { ...emptyScope, continuation: { targetFolder } },
    })
  }
  const children = await listAllChildren(listChildren, target.row.id, budget)
  return folderResult({
    status: 'found', inspected: 1, listingRows, contentReads: 1, folder: target.row, pages: children.rows,
    nextLookup: null,
    completeness: completenessOf({
      truncated: listed.truncated || children.truncated,
      serverHasMore: listed.serverHasMore || children.serverHasMore,
      reason: 'historical-folder',
    }),
    reason: children.reason ?? listed.reason,
    scope: {
      listingRows, contentReads: 1,
      pageCount: listed.pageCount + children.pageCount,
      requestCount: listed.requestCount + children.requestCount,
      continuation: children.continuation,
      complete: !(listed.truncated || children.truncated || listed.serverHasMore || children.serverHasMore),
    },
  })
}

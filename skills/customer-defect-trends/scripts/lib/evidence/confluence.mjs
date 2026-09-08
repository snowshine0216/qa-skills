import { completeStatus, truncatedStatus, unknownStatus } from './completeness.mjs'

const MONTH_FOLDER_RE = /^\s*(\d{2})[._](\d{2})\s*$/

export function parseMonthFolder(title) {
  const match = MONTH_FOLDER_RE.exec(String(title ?? ''))
  if (!match) return null
  return { token: `${match[1]}.${match[2]}`, recency: Number(match[1] + match[2]) }
}

async function listAllChildren(listChildren, pageId) {
  const rows = []
  let start = 0
  let truncated = false
  let serverHasMore = false
  for (;;) {
    const page = await listChildren({ pageId, start })
    rows.push(...(page.rows ?? page.children ?? []))
    if (page.truncated) truncated = true
    if (page.serverHasMore) serverHasMore = true
    if (page.nextStart == null) break
    start = page.nextStart
  }
  return { rows, truncated, serverHasMore }
}

function completenessOf({ truncated, serverHasMore, reason }) {
  if (truncated) {
    return truncatedStatus({
      capReason: 'client-row-cap',
      reason,
      serverHasMore,
    })
  }
  return completeStatus(reason)
}

function monthFolders(rows) {
  return rows
    .map((row) => ({ row, parsed: parseMonthFolder(row.title) }))
    .filter((entry) => entry.parsed)
    .sort((a, b) => b.parsed.recency - a.parsed.recency)
}

export async function discoverHistoricalFolder({
  listChildren,
  indexPageId,
  targetFolder,
  budget = {},
}) {
  const listed = await listAllChildren(listChildren, indexPageId)
  const folders = monthFolders(listed.rows)
  const maxFolders = budget.maxFolders ?? Number.POSITIVE_INFINITY
  let inspected = 0
  let truncated = listed.truncated
  let serverHasMore = listed.serverHasMore

  for (const { row, parsed } of folders) {
    if (inspected >= maxFolders) {
      return {
        status: 'exhausted',
        inspected,
        folder: null,
        pages: [],
        nextLookup: `confluence-folder:${targetFolder}`,
        completeness: unknownStatus('maxFolders'),
      }
    }
    inspected += 1
    if (parsed.token !== targetFolder) continue
    const children = await listAllChildren(listChildren, row.id)
    truncated = truncated || children.truncated
    serverHasMore = serverHasMore || children.serverHasMore
    return {
      status: 'found',
      inspected,
      folder: row,
      pages: children.rows,
      nextLookup: null,
      completeness: completenessOf({
        truncated,
        serverHasMore,
        reason: 'historical-folder',
      }),
    }
  }

  return {
    status: truncated ? 'truncated' : 'not-found',
    inspected,
    folder: null,
    pages: [],
    nextLookup: truncated ? `confluence-folder:${targetFolder}` : null,
    completeness: completenessOf({
      truncated,
      serverHasMore,
      reason: truncated ? 'server-has-more' : 'folder-not-listed',
    }),
  }
}

import { buildAcquisitionReceipt } from '../evidence/acquisitionReceipt.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])

function clockOf(clock, extra = {}) {
  return { startedAt: clock.startedAt, finishedAt: clock.finishedAt, ...extra }
}

function sourceKindOf(row) {
  const kind = row?.sourceKind
  if (kind === 'jira-issue' || kind === 'jira-comments' || kind === 'github-search' || kind === 'github-pr'
    || kind === 'github-files' || kind === 'lineage' || kind === 'fix-containment' || kind === 'product-manifest'
    || kind === 'feature-pr-inventory' || kind === 'confluence-page' || kind === 'portal-plan' || kind === 'planner-plan'
    || kind === 'xmind-attachment' || kind === 'execution-source' || kind === 'coverage-instrumentation'
    || kind === 'exposure-source') return kind
  if (kind === 'historical-source-manifest') return 'lineage'
  if (typeof row?.path === 'string' && /coverage/.test(row.path)) return 'coverage-instrumentation'
  return 'execution-source'
}

export function localReplayReceipt({ row, status, reason, requestCount, contentDigests, clock, nextAction = null }) {
  const sourceKind = sourceKindOf(row)
  const identity = row.sourceIdentity ?? row.path
  return buildAcquisitionReceipt({
    sourceKind, sourceLocator: { kind: sourceKind, key: identity, path: row.path },
    scope: { caseKeys: [identity], sourceKeys: [identity], complete: status === 'captured', missingDimensions: status === 'captured' ? [] : [sourceKind] },
    query: status === 'not-attempted' ? null : { method: 'readFile', path: row.path },
    status, reason, pageCount: status === 'not-attempted' ? 0 : 1, itemCount: status === 'captured' ? 1 : 0,
    serverHasMore: false, truncated: false, requestCount, continuation: null, nextAction,
    contentDigests, resultingFields: status === 'captured' ? ['retainedBytes'] : [], ...clockOf(clock),
  })
}

export function confluenceReceipt({ page, status, reason, requestCount, pageCount, continuation, version, contentDigests, clock, nextAction = null }) {
  const historical = status === 'captured' && continuation == null && pageCount === 1
  return buildAcquisitionReceipt({
    sourceKind: 'confluence-page',
    sourceLocator: { kind: 'confluence-page', key: page.pageId, pageId: page.pageId, sourceKey: page.sourceKey },
    scope: {
      caseKeys: [page.sourceKey], sourceKeys: [page.sourceKey],
      complete: historical, missingDimensions: historical ? [] : ['confluence-history'],
    },
    query: { method: 'GET', path: page.history?.path ?? page.body?.path, pageId: page.pageId },
    requestedVersion: version ?? null, resolvedVersion: version ?? null,
    status, reason, pageCount, itemCount: status === 'captured' ? 1 : 0,
    serverHasMore: continuation != null, truncated: continuation != null || status === 'truncated',
    requestCount, continuation, nextAction, contentDigests,
    resultingFields: status === 'captured' ? ['confluenceStorage'] : [], ...clockOf(clock),
  })
}

export function typedMissing(receipts) {
  return listed(receipts).flatMap((row) => {
    if (row.status === 'not-attempted') return [{ reason: 'not-attempted', fieldPath: row.sourceKind, sourceKind: row.sourceKind }]
    if (row.status === 'historical-version-unavailable' || row.status === 'not-found-in-scope') {
      return [{ reason: 'searched-unavailable', fieldPath: row.sourceKind, sourceKind: row.sourceKind }]
    }
    if (row.status === 'truncated' || row.truncated === true || row.continuation != null) {
      return [{ reason: 'captured-partial', fieldPath: row.sourceKind, sourceKind: row.sourceKind }]
    }
    return []
  })
}

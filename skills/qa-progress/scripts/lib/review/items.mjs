import { normalizeReviewItem } from './automation.mjs'
const streams = { 'ai-verify': 'rtt', 'pull-request': 'script-fix', 'qa-plans': 'feature-testing', customer: 'rca', 'rca-candidate': 'rca' }
const identity = item => JSON.stringify([item.sourceId, item.kind, item.key, item.eventTime])
const supplied = (item, key) => item[key] === undefined ? item.metadata?.[key] ?? null : item[key]
function project(item, collection) {
  const stream = item.stream ?? streams[item.kind]
  if (!stream) return null
  const eventTime = item.time ?? item.eventTime ?? null
  const kind = item.kind
  const issueId = supplied(item, 'issueId')
  const axes = Object.fromEntries(['issueId', 'feature', 'startedAt', 'createdAt', 'discoveredAt', 'verificationAt'].map(key => [key, supplied(item, key)]))
  const logicalId = item.metadata?.logicalId ?? (issueId ? JSON.stringify([item.sourceId, item.kind, issueId, eventTime]) : null)
  const metadata = { ...item.metadata, ...(item.number != null ? { prNumber: item.number } : {}), ...axes, logicalId, status: supplied(item, 'status') ?? item.state ?? null, labels: [...(supplied(item, 'labels') ?? [])],
    resolvedAt: supplied(item, 'resolvedAt'), assistance: supplied(item, 'assistance'),
    author: item.authorLogin ?? item.metadata?.author ?? null, kindBasis: item.kind === 'pull-request' ? 'title-guess' : null,
    candidateEvidence: supplied(item, 'candidateEvidence'), summary: supplied(item, 'summary'),
    lineage: supplied(item, 'lineage'), stages: supplied(item, 'stages'),
    suggestion: supplied(item, 'suggestion') }
  const projected = { stream, kind, key: item.key ?? null, title: item.title ?? null, eventTime,
    observedAt: Object.hasOwn(item, 'observedAt') ? item.observedAt :
      Object.hasOwn(item.metadata ?? {}, 'observedAt') ? item.metadata.observedAt : collection.observedAt ?? null,
    outcome: item.outcome ?? item.state ?? null, reason: item.note || item.reason || item.code || null,
    sourceId: item.sourceId ?? null, sourceRef: item.sourceRef ?? item.sourcePath ?? null, metadata }
  return normalizeReviewItem({ id: identity(projected), ...projected })
}
// One projection is shared by daily reports and the rebuildable review index.
// Current membership is evidence even when event-window arithmetic is unavailable.
export function reviewItems(collection) {
  const items = [...(collection.knownItems ?? []), ...(collection.observations ?? [])]
    .map(item => project(item, collection)).filter(Boolean)
  return [...new Map(items.map(item => [item.id, item])).values()]
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

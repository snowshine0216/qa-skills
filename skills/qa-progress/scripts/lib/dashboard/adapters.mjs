import { projectFeatureCapture } from './feature-execution/evidence.mjs'
import { projectCandidateEvidence } from './rca/evidence.mjs'
import { projectRttEvidence } from './rtt/project.mjs'
import { normalizeReviewItem } from '../review/automation.mjs'
import { dirname, join } from 'node:path'
import { readHistoryWindow, historyDailyCollection } from '../history/project.mjs'
import { sourcePath, reviewInstant as instant } from './source.mjs'
const latestObservedAt = items => items.map(item => item.observedAt).filter(instant)
  .sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? null
export function assertSnapshot(data) {
  if (!(instant(data.observedAt) || /^\d{4}-\d{2}-\d{2}$/.test(data.observedDate ?? '')) || !data.sourceRef || !Array.isArray(data.items)) throw new Error('INVALID_SNAPSHOT')
}
export function snapshotItem(item, data) {
    if (!item.id || !item.stream || !item.kind || !item.key || (item.eventTime != null && !instant(item.eventTime))) throw new Error('INVALID_ITEM')
    const observedAt = (Object.hasOwn(item, 'observedAt') ? item.observedAt : data.observedAt) ?? null
    const observedDate = observedAt == null ? item.metadata?.observedDate ?? data.observedDate ?? null : null
    return normalizeReviewItem({ ...item, eventTime: item.eventTime ?? null, observedAt,
      sourceRef: item.sourceRef ?? data.sourceRef,
      metadata: { ...(item.metadata ?? {}), ...(observedDate ? { observedDate } : {}) } })
}
function snapshotItems(data) {
  assertSnapshot(data)
  return data.items.map(item => snapshotItem(item, data))
}
export async function projectSource(data, source, root) {
  if (source.type === 'feature-execution-capture') return projectFeatureCapture(data, source, root)
  if (source.type === 'item-snapshot' && data.sourceId === 'rca-candidates') return projectCandidateEvidence(data, source, root)
  if (source.type === 'github-pr-evidence') throw new Error('PR_ACQUISITION_REQUIRED')
  if (source.type === 'rtt-verification-evidence') return projectRttEvidence(data)
  if (source.type === 'item-snapshot' && data.schema === 'qa-progress-review-items/v1') return { ...data, items: snapshotItems(data) }
  if (source.type === 'daily-report' && data.schema === 'qa-progress-daily/v1') return { ...data, items: (data.items ?? []).map(normalizeReviewItem),
    observedAt: data.observedAt ?? latestObservedAt(data.items ?? []),
    gaps: [...(data.gaps ?? []), ...(data.items ? [] : [{ code: 'legacy-report-items-unavailable', sourceId: source.id }])] }
  if (source.type === 'collection' && data.schema === 'qa-progress-daily-collection/v1' &&
    !(data.knownItems?.length || data.observations?.length)) return { ...data, items: [] }
  if (!['collection', 'capture-receipt'].includes(source.type)) throw new Error('UNSUPPORTED_SOURCE_SCHEMA')
  const { reviewItems } = await import('../review/items.mjs')
  if (source.type === 'collection' && data.schema === 'qa-progress-daily-collection/v1') {
    const items = reviewItems(data)
    return { ...data, items, observedAt: source.observedAt ?? data.observedAt ?? latestObservedAt(items) }
  }
  if (source.type === 'capture-receipt') {
    const captureRoot = dirname(dirname(sourcePath(root, source.path)))
    const history = readHistoryWindow({ captures: [captureRoot], window: source.window, knowledgeCutoff: source.knowledgeCutoff })
    const collection = historyDailyCollection(history)
    const observations = collection.observations.map((item, index) => ({ ...item, observedAt: history.observations[index].observedAt,
      sourceRef: join(captureRoot, history.observations[index].provenance[0].path),
      metadata: { ...item.metadata, provenance: history.observations[index].provenance } }))
    return { ...history, items: reviewItems({ ...collection, observations }), observedAt: latestObservedAt(history.observations) }
  }
  throw new Error('UNSUPPORTED_SOURCE_SCHEMA')
}

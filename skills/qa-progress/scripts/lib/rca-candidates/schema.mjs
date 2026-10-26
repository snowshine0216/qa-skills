import { instant } from '../daily/window.mjs'
import { relativePath } from './request.mjs'
const allowed = (data, keys) => data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data).every(key => keys.includes(key))
const TOP = ['schema', 'observedAt', 'generatedAt', 'sourceRef', 'sourceId', 'source', 'coverage', 'gaps', 'lastGoodSnapshot', 'stageTotals', 'items']
const ITEM = ['id', 'stream', 'kind', 'key', 'title', 'eventTime', 'observedAt', 'outcome', 'reason', 'sourceId', 'sourceRef', 'metadata']
const META = ['issueId', 'logicalId', 'createdAt', 'resolvedAt', 'status', 'resolution', 'stage', 'currentMembership', 'aliases', 'selectionWindow', 'queryFingerprint', 'priorSourceRef']
const validWindow = value => value === null || (allowed(value, ['start', 'end', 'timeZone', 'bounds']) &&
  instant(value.start) && instant(value.end) && value.start < value.end && value.timeZone === 'Asia/Shanghai' && value.bounds === '[start,end)')
const validReference = value => value === null || (allowed(value, ['path', 'sha256']) &&
  typeof value.path === 'string' && value.path.endsWith('.json') && /^[a-f0-9]{64}$/.test(value.sha256 ?? ''))
const textOrNull = value => value === null || typeof value === 'string'
function validItem(item) {
  const metadata = item?.metadata
  return allowed(item, ITEM) && allowed(metadata, META) && /^\d+$/.test(metadata.issueId ?? '') &&
    item.id === `rca-candidate:${metadata.issueId}` && metadata.logicalId === item.id &&
    item.stream === 'rca' && item.kind === 'rca-candidate' && item.eventTime === null && item.outcome === null &&
    item.sourceId === 'rca-candidates' && instant(item.observedAt) && /^[A-Z][A-Z0-9_]*-\d+$/.test(item.key ?? '') &&
    typeof item.title === 'string' && metadata.stage === 'unrecorded' && typeof metadata.currentMembership === 'boolean' && validWindow(metadata.selectionWindow) &&
    Array.isArray(metadata.aliases) && metadata.aliases.every(key => typeof key === 'string' && /^[A-Z][A-Z0-9_]*-\d+$/.test(key)) &&
    [metadata.status, metadata.resolution, metadata.createdAt, metadata.resolvedAt].every(textOrNull)
}
export function assertCandidateSnapshot(data) {
  if (!allowed(data, TOP) || data.schema !== 'qa-progress-review-items/v1' || data.sourceId !== 'rca-candidates' ||
    !instant(data.observedAt) || !instant(data.generatedAt) || !/^[a-f0-9]{64}$/.test(data.source?.queryFingerprint ?? '') ||
    !validReference(data.lastGoodSnapshot) || !['complete', 'partial', 'failed'].includes(data.coverage?.status) || !Array.isArray(data.items) ||
    !data.items.every(validItem) || new Set(data.items.map(item => item.id)).size !== data.items.length) throw new Error('INVALID_PRIOR_SNAPSHOT')
  relativePath(data.sourceRef)
  if (data.lastGoodSnapshot) relativePath(data.lastGoodSnapshot.path)
  for (const item of data.items) relativePath(item.sourceRef)
  return data
}

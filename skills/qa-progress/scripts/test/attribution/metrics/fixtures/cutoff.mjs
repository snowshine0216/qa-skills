import { projectIssueAttribution } from '../../../../lib/attribution/metrics/project.mjs'
export const before = '2026-10-28T01:59:59.999Z'
export const at = '2026-10-28T02:00:00Z'
export const after = '2026-10-28T02:00:00.001Z'
export const window = { start: '2026-10-26T16:00:00Z', end: '2026-10-27T16:00:00Z' }
export const issue = (extra = {}) => ({
  provider: 'site', issueId: '1', key: 'BCIN-1', labels: [], factsDigest: 'facts',
  createdAt: window.start, observedAt: '2026-10-27T02:00:00Z', ...extra,
})
export const answer = (extra = {}, snapshot = {}) => ({
  recordedAt: at, snapshot: {
    type: 'ai-label-confirmation', issueKey: 'BCIN-1', factsDigest: 'facts',
    labels: ['discovered'], ...snapshot,
  }, ...extra,
})
export const project = (issues, extra = {}) => projectIssueAttribution({
  issues, confirmations: [], window, knowledgeCutoff: before,
  coverage: { status: 'complete' }, ...extra,
})
export function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

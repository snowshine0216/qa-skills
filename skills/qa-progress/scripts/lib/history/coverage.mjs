const REQUIRED = { 'ai-label': ['created', 'labels'], 'ai-close': ['resolutiondate', 'labels'],
  'ai-verify': ['comment', 'labels'], 'pull-request': ['merged_at'], 'qa-plans': ['startedAt', 'summary.tc'] }
export const requiredFields = kind => REQUIRED[kind] ?? []
export function presentFields(kind, issues) {
  return requiredFields(kind).filter(field => issues.length > 0 && issues.every(issue => {
    if (kind === 'qa-plans') return field === 'startedAt' ? Boolean(issue.startedAt) : Boolean(issue.summary?.tc)
    if (kind === 'pull-request') return Boolean(issue.pull_request?.merged_at)
    return issue.fields?.[field] !== undefined && issue.fields[field] !== null
  }))
}
const KEY_FIELDS = ['code', 'key', 'issueId', 'sourcePath', 'pagesRead', 'httpStatus', 'page', 'reportedTotal']
export function safeGap(gap) {
  return { ...Object.fromEntries(KEY_FIELDS.filter(key => gap[key] !== undefined).map(key => [key, gap[key]])),
    action: gap.code === 'current-state-only'
      ? 'Current selector or mutable files cannot reconstruct removed membership or past snapshots.'
      : 'Inspect the keyed source evidence; supply authoritative history or retry an explicit capture.' }
}

import { assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { instant } from '../daily/window.mjs'
const sourceTime = value => value == null ? null : instant(typeof value === 'string' ? value.replace(/([+-]\d\d)(\d\d)$/, '$1:$2') : null) ? value : undefined
function itemOf(issue, context, previous) {
  const fields = issue?.fields
  if (!/^\d+$/.test(issue?.id ?? '') || !/^[A-Z][A-Z0-9_]*-\d+$/.test(issue?.key ?? '') ||
    typeof fields?.summary !== 'string' || !fields.summary.trim()) throw new Error('MALFORMED_CANDIDATE')
  const createdAt = sourceTime(fields.created), resolvedAt = sourceTime(fields.resolutiondate)
  if (createdAt === undefined || resolvedAt === undefined) throw new Error('INVALID_SOURCE_TIME')
  const epoch = resolvedAt ? Date.parse(resolvedAt.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) : NaN
  if (context.window && (!Number.isFinite(epoch) || epoch < Date.parse(context.window.start) || epoch >= Date.parse(context.window.end))) throw new Error('OUTSIDE_SELECTION_WINDOW')
  if (![fields.status?.name ?? null, fields.resolution?.name ?? null].every(value => value === null || typeof value === 'string')) throw new Error('MALFORMED_CANDIDATE')
  const logicalId = `rca-candidate:${issue.id}`
  const item = { id: logicalId, stream: 'rca', kind: 'rca-candidate', key: issue.key, title: fields.summary,
    eventTime: null, observedAt: context.observedAt, outcome: null, reason: 'Current-selector membership; stage unrecorded',
    sourceId: 'rca-candidates', sourceRef: context.sourceRef,
    metadata: { issueId: String(issue.id), logicalId, createdAt, resolvedAt, status: fields.status?.name ?? null,
      resolution: fields.resolution?.name ?? null, stage: 'unrecorded', currentMembership: true,
      aliases: [...new Set([...(previous?.metadata?.aliases ?? []), previous?.key, issue.key].filter(Boolean))].sort(),
      selectionWindow: context.window, queryFingerprint: context.definition.queryFingerprint } }
  assertSafeContent(item)
  return item
}
// Provider rows are isolated: neither malformed data nor unsafe titles enter retained evidence.
export function candidateMembers(issues, context, priorItems = []) {
  return issues.reduce((result, issue, index) => {
    try {
      const item = itemOf(issue, context, priorItems.find(prior => prior.metadata.issueId === String(issue?.id)))
      const duplicate = result.items.find(prior => prior.id === item.id)
      if (duplicate) {
        return JSON.stringify(duplicate) === JSON.stringify(item) ? result : { ...result,
          gaps: [...result.gaps, { code: 'conflicting-candidate-identity', index }] }
      }
      return { ...result, items: [...result.items, item] }
    } catch { return { ...result, gaps: [...result.gaps, { code: 'malformed-candidate', index }] } }
  }, { items: [], gaps: [] })
}

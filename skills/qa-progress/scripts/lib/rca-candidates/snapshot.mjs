import { candidateMembers } from './members.mjs'
function previousMembership(prior, items, complete, context) {
  return (prior?.items ?? []).filter(previous => !items.some(item => item.id === previous.id)).map(previous => {
    if (!complete || !previous.metadata.currentMembership) return previous
    return { ...previous, observedAt: context.observedAt, sourceRef: context.sourceRef,
      reason: 'no-longer-current-selector-match', metadata: { ...previous.metadata, currentMembership: false,
        priorSourceRef: previous.sourceRef, queryFingerprint: context.definition.queryFingerprint } }
  })
}
export function candidateSnapshot(context) {
  const { search, definition, prior, priorRef } = context
  const comparable = !prior || prior.source.queryFingerprint === definition.queryFingerprint
  const previous = comparable ? prior : null
  const members = candidateMembers(search.issues, context, prior?.items)
  const complete = search.status === 'complete' && search.terminalReached === true && members.gaps.length === 0
  const status = complete ? 'complete' : search.pages.length || members.items.length || search.status === 'complete' ? 'partial' : 'failed'
  const gaps = [...members.gaps, ...(!complete ? [{ code: 'selector-incomplete', readStatus: search.status }] : []),
    ...(!comparable ? [{ code: 'prior-query-incomparable' }] : []),
    { code: 'current-selector-only', message: 'Snapshot is current selector membership; historical candidate work and RCA stages are unavailable.' }]
  const eligible = previous?.coverage.status === 'complete'
  const carried = previousMembership(previous, members.items, complete && eligible, context)
  const lastGoodSnapshot = previous ? eligible ? priorRef : previous.lastGoodSnapshot ?? null : null
  return { schema: 'qa-progress-review-items/v1', observedAt: context.observedAt, generatedAt: context.generatedAt,
    sourceRef: context.sourceRef, sourceId: 'rca-candidates', source: { selector: 'ADR0047-current-customer-defects',
      query: definition.query, queryFingerprint: definition.queryFingerprint, parameterVersion: definition.parameterVersion },
    coverage: { status, terminalReached: search.terminalReached === true, temporalCapability: 'current-selector-snapshot',
      selectionWindow: context.window, pages: search.pages }, gaps, lastGoodSnapshot,
    stageTotals: { commissioned: null, analysis: null, posted: null },
    items: [...members.items, ...carried].sort((a, b) => a.id.localeCompare(b.id)) }
}

const keysOf = gap => [gap.key, gap.sourcePath, ...(gap.keys ?? []), ...(gap.sourceRefs ?? [])].filter(Boolean)
function actionOf(gap) {
  if (gap.action) return gap.action
  if (gap.code === 'verification-event-time-missing') return 'Locate authoritative ai-verify reason-comment/history timestamp; otherwise retain unknown.'
  if (gap.code === 'source-contract-unavailable' && gap.sourceId === 'fix-outcomes') return 'Resolve the automation outcome source contract in #1119; retain unknown counts.'
  if (gap.code === 'source-contract-unavailable' && gap.sourceId === 'rca-stages') return 'Resolve the recorded RCA stage source contract in #1141; retain unrecorded stages.'
  return 'Inspect the retained source receipt and acquire authoritative evidence for this gap; retain unknown until verified.'
}
function gapEntries(sources, items) {
  const declared = sources.flatMap(source => (source.gaps ?? []).map(gap => typeof gap === 'string' ?
    { sourceId: source.id, code: gap } : { sourceId: source.id, ...gap }))
  const missingTimes = items.filter(item => item.stream === 'rtt' && !item.eventTime).map(item => ({
    sourceId: item.sourceId ?? item.intakeSourceId ?? 'rtt', code: 'verification-event-time-missing', key: item.key,
    message: 'Known RTT membership has no authoritative verification event time.' }))
  return [...declared, ...missingTimes]
}
export function reviewGaps(sources, items) {
  const grouped = gapEntries(sources, items).reduce((result, gap) => {
    const action = actionOf(gap)
    const key = JSON.stringify([gap.sourceId, gap.code, gap.message ?? '', action])
    const prior = result[key]
    return { ...result, [key]: { sourceId: gap.sourceId, code: gap.code, message: gap.message ?? null, action,
      keys: [...new Set([...(prior?.keys ?? []), ...keysOf(gap)])].sort() } }
  }, {})
  return Object.values(grouped).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
}

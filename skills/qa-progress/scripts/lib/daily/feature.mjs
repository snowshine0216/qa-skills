const total = (items, key) => items.reduce((sum, item) => sum + item.summary.tc[key], 0)
const detail = (item, outcome, reason, note) => ({ time: item.time, item: item.key, outcome, reason, note })
export function featureStream(collection, base) {
  const source = collection.sources.find(item => item.id === 'qa-plans')
  if (!source) return base
  const items = collection.observations.filter(item => item.kind === 'qa-plans')
  const readable = ['complete', 'partial'].includes(source.state)
  const tc = readable ? `${total(items, 'pass')} passed / ${total(items, 'fail')} failed / ${total(items, 'blocked')} blocked TCs` : 'Source unavailable'
  const details = items.flatMap(item => [
    ...(item.inProgress ? [detail(item, 'in-progress', item.runState, 'Run still in progress')] : []),
    ...item.summary.trueFails.map(row => detail(item, 'failed', row.verdict, `${row.id}${row.jira ? ` · ${row.jira}` : ''}`)),
    ...item.summary.blocked.map(row => detail(item, 'blocked', row.kind, row.finding)),
  ])
  return { ...base, state: source.state, handled: readable ? items.filter(item => !item.inProgress).length : null,
    inProgress: readable ? items.filter(item => item.inProgress).length : null,
    quality: `${tc}; run outcome verdicts unavailable`, details }
}

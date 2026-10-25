const total = (items, key) => items.reduce((sum, item) => sum + item.summary.tc[key], 0)
const candidateCount = (items, key) => items.reduce((sum, item) => sum + item.summary[key].length, 0)
const detail = (item, outcome, reason, note) => ({ time: item.time, item: item.key, outcome, reason, note })
export function featureStream(collection, base) {
  const source = collection.sources.find(item => item.id === 'qa-plans')
  const units = { unit: 'TC', inProgressUnit: 'runs' }
  if (!source) return { ...base, ...units }
  const items = collection.observations.filter(item => item.kind === 'qa-plans')
  const readable = ['complete', 'partial'].includes(source.state) && (items.length > 0 || source.state === 'complete')
  const quality = readable ? `Defect candidates: ${candidateCount(items, 'trueFails')} true / ${candidateCount(items, 'falseFails')} false / ${candidateCount(items, 'awaiting')} awaiting` : 'TC Summary unavailable'
  const details = items.flatMap(item => [
    ...(item.inProgress ? [detail(item, 'in-progress', item.runState, 'Run still in progress')] : []),
    ...item.summary.trueFails.map(row => detail({ ...item, key: `${item.key}/${row.id}` }, 'failed', row.verdict, `${row.id}${row.jira ? ` · ${row.jira}` : ''}`)),
    ...item.summary.falseFails.map(row => detail({ ...item, key: `${item.key}/${row.id}` }, 'false-alarm', row.reasonCategory || 'false-alarm', row.reason)),
    ...item.summary.blocked.map(row => detail(item, 'blocked', row.kind, row.finding)),
  ])
  return { ...base, ...units, state: source.state, handled: readable ? total(items, 'total') - total(items, 'notRun') : null,
    succeeded: readable ? total(items, 'pass') : null, failed: readable ? total(items, 'fail') : null,
    blocked: readable ? total(items, 'blocked') : null,
    inProgress: readable ? items.filter(item => item.inProgress).length : null,
    quality, details }
}

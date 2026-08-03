const normalizedItem = item => ({
  ...item,
  id: String(item.id),
  status: item.status ?? 'pending',
  attempts: item.attempts ?? 0,
})

export function createQueue({ runId, items }) {
  return {
    schema_version: 1,
    run_id: runId,
    items: items.map(normalizedItem).sort((left, right) => left.id.localeCompare(right.id)),
  }
}

export function transitionQueue(queue, itemId, status, patch = {}) {
  const id = String(itemId)
  if (!queue.items.some(item => item.id === id)) throw new Error(`Unknown queue item "${id}"`)
  return {
    ...queue,
    items: queue.items.map(item => item.id === id ? { ...item, ...patch, status } : item),
  }
}

export function queueItemsForMode(queue, mode) {
  if (mode === 'retry-failed') {
    return queue.items.filter(item => item.status === 'failed' && item.retryable === true)
  }
  return queue.items.filter(item => ['pending', 'running', 'prepared'].includes(item.status))
}

export function queueCounts(queue) {
  return queue.items.reduce((counts, item) => ({
    ...counts,
    [item.status]: (counts[item.status] ?? 0) + 1,
  }), {})
}

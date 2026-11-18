// Bounded-concurrency async map: at most `limit` calls of `fn` in flight, results in input
// order (deterministic whatever order the calls finish in). A rejection rejects the whole map,
// as Promise.all does; callers that must not fail catch inside `fn`.

/** @returns {Promise<any[]>} fn(item, index) for every item, in input order */
export const mapLimit = async (items, limit, fn) => {
  const results = new Array(items.length)
  const queue = items.map((item, index) => ({ item, index }))
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      results[next.index] = await fn(next.item, next.index)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker))
  return results
}

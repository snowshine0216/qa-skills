export async function runWorkerPool(items, { limit, worker, keyOf = item => item.id }) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('worker limit must be a positive integer')
  let nextIndex = 0
  let active = 0
  let maxConcurrency = 0
  const results = []

  const runNext = async () => {
    while (nextIndex < items.length) {
      const item = items[nextIndex]
      nextIndex += 1
      active += 1
      maxConcurrency = Math.max(maxConcurrency, active)
      try {
        results.push(await worker(item))
      } finally {
        active -= 1
      }
    }
  }

  const workerCount = Math.min(limit, items.length)
  await Promise.all(Array.from({ length: workerCount }, runNext))
  return {
    results: results.sort((left, right) => String(keyOf(left)).localeCompare(String(keyOf(right)))),
    max_concurrency: maxConcurrency,
  }
}

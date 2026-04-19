/**
 * Sliding window semaphore — runs an array of async tasks with a concurrency cap.
 *
 * Pure in shape: takes tasks + cap, returns promise of results in input order.
 * No shared mutable state leaks outside this function.
 *
 * @param {Array<() => Promise<unknown>>} tasks - Array of thunks to execute
 * @param {number} concurrency - Maximum number of tasks running simultaneously
 * @returns {Promise<unknown[]>} Results in the same order as tasks
 */
export async function runWithSlidingWindow(tasks, concurrency) {
  if (tasks.length === 0) return []

  const results = new Array(tasks.length)
  let nextIndex = 0

  // Each "worker" picks up the next available task until all are done.
  async function worker() {
    while (true) {
      const index = nextIndex++
      if (index >= tasks.length) return
      results[index] = await tasks[index]()
    }
  }

  const workerCount = Math.min(concurrency, tasks.length)
  await Promise.all(Array.from({ length: workerCount }, worker))

  return results
}

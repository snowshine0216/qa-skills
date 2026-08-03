import { atomicWriteJson } from './writeCoordinator.mjs'
import { transitionQueue } from './queueState.mjs'

export async function createQueueCoordinator(path, initialQueue) {
  let queue = initialQueue
  let chain = Promise.resolve()
  await atomicWriteJson(path, queue)
  return {
    transition: (id, status, patch = {}) => {
      chain = chain.then(async () => {
        queue = transitionQueue(queue, id, status, patch)
        await atomicWriteJson(path, queue)
      })
      return chain
    },
    value: async () => { await chain; return queue },
  }
}

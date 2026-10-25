// Schedule real filesystem operations; never replace the store's persistence behavior.
const deferred = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
export function interleavedBatchStores(store, id) {
  const bothScanned = deferred(), firstSaved = deferred()
  let scans = 0
  return [0, 1].map(index => {
    let reads = 0
    return {
      read: async (key, options) => {
        if (key !== id || options?.revision) return store.read(key, options)
        reads += 1
        if (reads === 1) {
          const snapshot = await store.read(key, options)
          scans += 1
          if (scans === 2) bothScanned.resolve()
          await bothScanned.promise
          return snapshot
        }
        if (index === 1 && reads === 2) await firstSaved.promise
        return store.read(key, options)
      },
      append: async request => {
        const result = await store.append(request)
        if (index === 0 && request.id === id) firstSaved.resolve()
        return result
      },
    }
  })
}

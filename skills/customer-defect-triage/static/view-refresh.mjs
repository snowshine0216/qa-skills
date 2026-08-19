export function createViewRefresh({ isBusy, load, paint }) {
  let generation = 0
  let pendingQuery
  let pendingLoad = false
  let pendingPaint = false

  function isCurrent(value) {
    return value === generation
  }

  function startLoad(query) {
    pendingLoad = false
    pendingPaint = false
    return Promise.resolve(load({ query, generation }))
  }

  function requestLoad(query) {
    generation += 1
    pendingQuery = query
    if (isBusy()) {
      pendingLoad = true
      return { deferred: true, generation }
    }
    return startLoad(query)
  }

  function requestPaint(generationValue) {
    if (generationValue != null && !isCurrent(generationValue)) return { stale: true }
    if (isBusy()) {
      if (generationValue == null) pendingPaint = true
      return { deferred: true }
    }
    paint()
    return { painted: true }
  }

  function onBusyCleared() {
    if (pendingLoad) return startLoad(pendingQuery)
    if (pendingPaint) {
      pendingPaint = false
      paint()
      return { painted: true }
    }
    return { replayed: false }
  }

  return { requestLoad, requestPaint, onBusyCleared, isCurrent }
}

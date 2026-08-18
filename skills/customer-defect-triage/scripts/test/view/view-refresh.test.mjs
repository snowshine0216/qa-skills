import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createViewRefresh } from '../../../static/view-refresh.mjs'

const appSource = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../../../static/app.js'),
  'utf8',
)

const deferred = () => {
  let resolve
  const promise = new Promise((next) => { resolve = next })
  return { promise, resolve }
}

describe('createViewRefresh', () => {
  it('records a load while busy and replays the latest query when busy clears', async () => {
    let busy = true
    const loads = []
    const refresh = createViewRefresh({
      isBusy: () => busy,
      load: ({ query }) => { loads.push(query) },
      paint: () => {},
    })
    expect(refresh.requestLoad({ view: 'journal' })).toMatchObject({ deferred: true })
    expect(refresh.requestLoad({ view: 'summary' })).toMatchObject({ deferred: true })
    expect(loads).toEqual([])
    busy = false
    await refresh.onBusyCleared()
    expect(loads).toEqual([{ view: 'summary' }])
  })

  it('does not call load while busy even when query was already updated', () => {
    const loads = []
    const refresh = createViewRefresh({
      isBusy: () => true,
      load: ({ query }) => { loads.push(query) },
      paint: () => {},
    })
    const query = { view: 'journal' }
    refresh.requestLoad(query)
    expect(loads).toEqual([])
  })

  it('ignores a load completion whose generation is no longer current', async () => {
    const first = deferred()
    const applied = []
    let busy = false
    let refresh
    refresh = createViewRefresh({
      isBusy: () => busy,
      load: async ({ query, generation }) => {
        if (query.view === 'live') await first.promise
        if (!refresh.isCurrent(generation)) return
        applied.push(query.view)
      },
      paint: () => {},
    })
    const stale = refresh.requestLoad({ view: 'live' })
    busy = true
    refresh.requestLoad({ view: 'journal' })
    first.resolve()
    await stale
    busy = false
    await refresh.onBusyCleared()
    expect(applied).toEqual(['journal'])
  })

  it('ignores paint from a stale generation after busy clears', async () => {
    const first = deferred()
    const paints = []
    let busy = false
    let refresh
    refresh = createViewRefresh({
      isBusy: () => busy,
      load: async ({ query, generation }) => {
        if (query.view === 'live') await first.promise
        refresh.requestPaint(generation)
      },
      paint: () => { paints.push(true) },
    })
    const stale = refresh.requestLoad({ view: 'live' })
    busy = true
    refresh.requestLoad({ view: 'journal' })
    first.resolve()
    await stale
    busy = false
    await refresh.onBusyCleared()
    expect(paints).toHaveLength(1)
  })

  it('replays a paint skipped while busy when no load is pending', () => {
    let busy = true
    const paints = []
    const refresh = createViewRefresh({
      isBusy: () => busy,
      load: () => {},
      paint: () => { paints.push(true) },
    })
    expect(refresh.requestPaint()).toMatchObject({ deferred: true })
    expect(paints).toEqual([])
    busy = false
    refresh.onBusyCleared()
    expect(paints).toEqual([true])
  })

  it('wires popstate to update query then requestLoad, and replays after assign busy', () => {
    const submitSource = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../../static/assign-submit.mjs'),
      'utf8',
    )
    expect(appSource).toMatch(/createViewRefresh/)
    expect(appSource).toMatch(/state\.query = parseView\(location\.search\)\s*load\(\)/)
    expect(appSource).toMatch(/onBusyCleared:\s*\(\)\s*=>\s*refresh\.onBusyCleared\(\)/)
    expect(submitSource).toMatch(/commandId: draft\.commandId/)
    expect(submitSource).toMatch(/classifyAssignResult/)
    expect(submitSource).not.toMatch(/mutationAnnouncement\(\s*500/)
  })
})

import { describe, expect, it } from 'vitest'
import { watchStart, watchStep } from '../../../ui/js/refreshWatch.js'

const running = { state: 'running', current: { source: 'jira' } }
const done = { state: 'done', seconds: 9 }
const stale = { state: 'stale' }

describe('refresh watch (pure)', () => {
  it('a failed poll keeps watching and paints nothing', () => {
    const watch = watchStart(false)
    expect(watchStep(watch, null)).toEqual({ watch, paint: null, done: false, finished: null })
  })

  it('running paints the snapshot and remembers it ran', () => {
    expect(watchStep(watchStart(true), running)).toEqual({ watch: { own: true, sawRunning: true }, paint: running, done: false, finished: null })
  })

  it('an own refresh ignores the previous run\'s done snapshot until its own run shows up', () => {
    expect(watchStep(watchStart(true), done)).toMatchObject({ done: false, paint: null })
  })

  it('a watched external collect that ends stops the watch, clears the panel and hands over its snapshot', () => {
    expect(watchStep(watchStart(false), done)).toEqual({ watch: { own: false, sawRunning: false }, paint: { state: 'idle' }, done: true, finished: done })
  })

  it('an own refresh that ends stops polling but leaves the reload to its POST result', () => {
    const seen = watchStep(watchStart(true), running).watch
    expect(watchStep(seen, done)).toMatchObject({ done: true, finished: null })
  })

  it('a failed collect stays on screen with its error', () => {
    const failed = { state: 'error', error: 'ROWS_REJECTED' }
    expect(watchStep(watchStart(false), failed)).toMatchObject({ done: true, paint: failed, finished: failed })
  })

  it('a stale collect stays on screen as stale', () => {
    expect(watchStep(watchStart(false), stale)).toMatchObject({ done: true, paint: stale, finished: stale })
  })
})

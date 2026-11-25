import { describe, expect, it } from 'vitest'
import { byNewestRelease, frozen, isReleaseName, newestRelease, trackedReleases } from '../../lib/delivery/releases.mjs'

describe('release names', () => {
  it('accepts release versions and refuses anything else', () => {
    expect(['26.12', '27.1', '26.12.1'].every(isReleaseName)).toBe(true)
    expect(['26.12 OR 1=1', '', '26', 'Urgent Research', '26.12"', null, 2612].some(isReleaseName)).toBe(false)
  })
})

describe('trackedReleases', () => {
  it('replays adds and removes over the defaults, in order', () => {
    const lines = [
      { at: '2026-11-25T01:00:00Z', action: 'add', release: '27.1' },
      { at: '2026-11-25T02:00:00Z', action: 'remove', release: '26.12' },
      { at: '2026-11-25T03:00:00Z', action: 'add', release: '26.12' },
    ]
    expect(trackedReleases(['26.12'], lines)).toEqual(['27.1', '26.12'])
  })

  it('ignores malformed lines and duplicate adds', () => {
    const lines = [{ action: 'add', release: '26.12' }, { action: 'add', release: 'x' }, { action: 'drop', release: '27.1' }, null]
    expect(trackedReleases(['26.12'], lines)).toEqual(['26.12'])
  })

  it('does not change its arguments', () => {
    const defaults = Object.freeze(['26.12'])
    const lines = Object.freeze([Object.freeze({ action: 'remove', release: '26.12' })])
    expect(trackedReleases(defaults, lines)).toEqual([])
  })
})

describe('frozen', () => {
  it('freezes a release more than 90 days after its release date', () => {
    expect(frozen('2026-12-11', '2027-03-11')).toBe(false)
    expect(frozen('2026-12-11', '2027-03-12')).toBe(true)
  })

  it('never freezes a release without a known release date', () => {
    expect(frozen(null, '2030-01-01')).toBe(false)
    expect(frozen('not a date', '2030-01-01')).toBe(false)
  })
})

describe('release order (the tab default is the newest tracked release)', () => {
  it('orders by version number, newest first, not as text', () => {
    expect(['26.9', '27.1', '26.12', '26.12.1', '26.10'].sort(byNewestRelease)).toEqual(['27.1', '26.12.1', '26.12', '26.10', '26.9'])
    expect(newestRelease(['26.9', '26.12', '26.10'])).toBe('26.12')
    expect(newestRelease([])).toBeNull()
    expect(newestRelease(['bad', '26.1'])).toBe('26.1')
  })

  it('does not reorder its input', () => {
    const list = Object.freeze(['26.9', '26.12'])
    expect(newestRelease(list)).toBe('26.12')
    expect(list).toEqual(['26.9', '26.12'])
  })
})

import { describe, it, expect, vi, afterEach } from 'vitest'
import { toSpectreJsonUrl, fetchSpectreImages } from './fetch-spectre.mjs'

describe('toSpectreJsonUrl', () => {
  it('strips fragment and appends .json', () => {
    const result = toSpectreJsonUrl('http://10.23.33.4:3000/projects/wdio_ci/suites/123/runs/456#test_6382357')
    expect(result).toBe('http://10.23.33.4:3000/projects/wdio_ci/suites/123/runs/456.json')
  })

  it('works when no fragment present', () => {
    const result = toSpectreJsonUrl('http://spectre/projects/wdio/suites/1/runs/99')
    expect(result).toBe('http://spectre/projects/wdio/suites/1/runs/99.json')
  })

  it('strips #test_N fragment exactly', () => {
    const result = toSpectreJsonUrl('http://spectre/projects/p/suites/s/runs/1034#test_9999')
    expect(result).not.toContain('#')
    expect(result.endsWith('.json')).toBe(true)
  })
})

describe('fetchSpectreImages error handling', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('returns unavailable on TypeError (network error)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const result = await fetchSpectreImages('http://spectre/projects/p/suites/s/runs/1', '/tmp/test-dir')
    expect(result.spectreStatus).toBe('unavailable')
  })

  it('re-throws non-network errors (programmer errors)', async () => {
    const err = new RangeError('unexpected index')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(err))
    await expect(fetchSpectreImages('http://spectre/projects/p/suites/s/runs/1', '/tmp/test-dir'))
      .rejects.toThrow('unexpected index')
  })
})

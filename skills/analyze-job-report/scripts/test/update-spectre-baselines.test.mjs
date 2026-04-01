import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { buildUpdateBaselineUrl, updateSpectreBaseline, updateBaselineForFailures } from '../update-spectre-baselines.mjs'

const SPECTRE_URL = 'http://10.23.33.4:3000/projects/wdio_ci/suites/1/runs/887#test_6382336'
const SPECTRE_URL_NO_FRAGMENT = 'http://10.23.33.4:3000/projects/wdio_ci/suites/1/runs/887'
const SPECTRE_URL_EMPTY_UID = 'http://10.23.33.4:3000/projects/wdio_ci/suites/1/runs/887#test_'

afterEach(() => { vi.restoreAllMocks() })

// ---------------------------------------------------------------------------
// buildUpdateBaselineUrl — pure
// ---------------------------------------------------------------------------

describe('buildUpdateBaselineUrl', () => {
  it('builds the POST URL from a Spectre URL with fragment', () => {
    expect(buildUpdateBaselineUrl(SPECTRE_URL)).toBe('http://10.23.33.4:3000/tests/6382336')
  })

  it('returns null when uid cannot be extracted (no fragment)', () => {
    expect(buildUpdateBaselineUrl(SPECTRE_URL_NO_FRAGMENT)).toBeNull()
  })

  it('returns null when fragment is empty after prefix strip', () => {
    expect(buildUpdateBaselineUrl(SPECTRE_URL_EMPTY_UID)).toBeNull()
  })

  it('passes SSRF guard when SPECTRE_BASE_URL matches spectreUrl origin', () => {
    const config = { SPECTRE_BASE_URL: 'http://10.23.33.4:3000' }
    expect(buildUpdateBaselineUrl(SPECTRE_URL, config)).toBe('http://10.23.33.4:3000/tests/6382336')
  })

  it('throws SSRF guard error when SPECTRE_BASE_URL does not match spectreUrl origin', () => {
    const config = { SPECTRE_BASE_URL: 'http://trusted.host:3000' }
    expect(() => buildUpdateBaselineUrl(SPECTRE_URL, config)).toThrow('SSRF guard')
  })
})

// ---------------------------------------------------------------------------
// updateSpectreBaseline — I/O (fetch mocked)
// ---------------------------------------------------------------------------

describe('updateSpectreBaseline', () => {
  it('returns { uid, url, status } on 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }))
    const result = await updateSpectreBaseline(SPECTRE_URL)
    expect(result).toEqual({ uid: '6382336', url: 'http://10.23.33.4:3000/tests/6382336', status: 200 })
  })

  it('throws on 401 (non-5xx error, no retry)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, statusText: 'Unauthorized' }))
    await expect(updateSpectreBaseline(SPECTRE_URL)).rejects.toThrow('401')
  })

  it('retries once on 5xx and returns 200 on second attempt', async () => {
    vi.useFakeTimers()
    try {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({ ok: false, status: 500, statusText: 'Internal Server Error' })
        .mockResolvedValueOnce({ ok: true, status: 200 })
      vi.stubGlobal('fetch', fetchMock)
      const resultPromise = updateSpectreBaseline(SPECTRE_URL)
      await vi.runAllTimersAsync()
      expect((await resultPromise).status).toBe(200)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('throws after retry when both attempts return 5xx', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503, statusText: 'Service Unavailable' }))
      const resultPromise = updateSpectreBaseline(SPECTRE_URL)
      // Attach rejection handler before advancing timers to avoid unhandled rejection
      const assertion = expect(resultPromise).rejects.toThrow('503')
      await vi.runAllTimersAsync()
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })

  it('throws on network timeout', async () => {
    const timeoutErr = new DOMException('The operation was aborted', 'TimeoutError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeoutErr))
    await expect(updateSpectreBaseline(SPECTRE_URL)).rejects.toThrow()
  })

  it('includes Authorization header when SPECTRE_API_TOKEN is set', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    await updateSpectreBaseline(SPECTRE_URL, { SPECTRE_API_TOKEN: 'mytoken' })
    expect(fetchMock).toHaveBeenCalledWith(
      'http://10.23.33.4:3000/tests/6382336',
      expect.objectContaining({ headers: { Authorization: 'Bearer mytoken' } })
    )
  })

  it('throws when uid cannot be extracted from spectreUrl', async () => {
    await expect(updateSpectreBaseline(SPECTRE_URL_NO_FRAGMENT)).rejects.toThrow('Cannot extract test UID')
  })
})

// ---------------------------------------------------------------------------
// updateBaselineForFailures — I/O
// ---------------------------------------------------------------------------

describe('updateBaselineForFailures', () => {
  it('only processes failures with update_baseline verdict and spectreUrl', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)

    const failures = [
      { tcId: 'TC001', verdict: { verdict: 'update_baseline' }, spectreUrl: SPECTRE_URL },
      { tcId: 'TC002', verdict: { verdict: 'false_alarm' }, spectreUrl: SPECTRE_URL },
      { tcId: 'TC003', verdict: { verdict: 'real_failure' } },
    ]
    const results = await updateBaselineForFailures(failures)
    expect(results).toHaveLength(1)
    expect(results[0].tcId).toBe('TC001')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('skips failures without spectreUrl even if verdict is update_baseline', async () => {
    vi.stubGlobal('fetch', vi.fn())
    const failures = [
      { tcId: 'TC001', verdict: { verdict: 'update_baseline' } },
    ]
    const results = await updateBaselineForFailures(failures)
    expect(results).toHaveLength(0)
  })

  it('returns error entry without throwing when one POST fails', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: 'Error' }))
      const failures = [
        { tcId: 'TC001', verdict: { verdict: 'update_baseline' }, spectreUrl: SPECTRE_URL },
      ]
      const resultPromise = updateBaselineForFailures(failures)
      // Attach handler before advancing timers to avoid unhandled rejection inside the per-item catch
      await vi.runAllTimersAsync()
      const results = await resultPromise
      expect(results).toHaveLength(1)
      expect(results[0].error).toBeTruthy()
      expect(results[0].tcId).toBe('TC001')
      expect(results[0].uid).toBe('6382336')       // uid extracted (best-effort; null for malformed URLs)
      expect(results[0].url).toBeNull()             // url is null when error thrown inside try
    } finally {
      vi.useRealTimers()
    }
  })

  it('returns results array with uid, url, status for successful updates', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }))
    const failures = [
      { tcId: 'TC001', verdict: { verdict: 'update_baseline' }, spectreUrl: SPECTRE_URL },
    ]
    const results = await updateBaselineForFailures(failures)
    expect(results[0]).toMatchObject({ tcId: 'TC001', uid: '6382336', status: 200 })
  })
})

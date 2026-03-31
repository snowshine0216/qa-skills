import { describe, it, expect, vi, afterEach } from 'vitest'
import { toSpectreJsonUrl, fetchSpectreImages, extractSpectreTestUid } from './fetch-spectre.mjs'

describe('extractSpectreTestUid', () => {
  it('extracts uid from #test_<n> fragment', () => {
    expect(extractSpectreTestUid('http://10.23.33.4:3000/projects/p/runs/887#test_6382336')).toBe('6382336')
  })

  it('returns null when no fragment', () => {
    expect(extractSpectreTestUid('http://10.23.33.4:3000/projects/p/runs/887')).toBeNull()
  })

  it('returns null when fragment is just #test_ with no uid', () => {
    expect(extractSpectreTestUid('http://10.23.33.4:3000/projects/p/runs/887#test_')).toBeNull()
  })

  it('returns null for non-numeric uid (path traversal guard)', () => {
    expect(extractSpectreTestUid('http://10.23.33.4:3000/projects/p/runs/887#test_../admin')).toBeNull()
  })
})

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

  it('returns unavailable when run page returns non-OK status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    const result = await fetchSpectreImages('http://spectre/projects/p/suites/s/runs/1#test_9999', '/tmp/test-dir')
    expect(result.spectreStatus).toBe('unavailable')
  })

  it('returns unavailable when test row not found in HTML', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '<html><body><tr id="test_0001"></tr></body></html>',
    }))
    const result = await fetchSpectreImages('http://spectre/projects/p/suites/s/runs/1#test_9999', '/tmp/test-dir')
    expect(result.spectreStatus).toBe('unavailable')
  })

  it('returns unavailable when matched test row has fewer than 3 media links', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      text: async () => `<tr id="test_9999"><td><a href="/media/B?sha=1"></a></td><td><a href="/media/A?sha=2"></a></td></tr>`,
    }))
    const result = await fetchSpectreImages('http://spectre/projects/p/suites/s/runs/1#test_9999', '/tmp/test-dir')
    expect(result.spectreStatus).toBe('unavailable')
  })
})

describe('fetchSpectreImages happy path', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('extracts baseline/actual/diff media hrefs from test row HTML', async () => {
    const html = `<html><body>
      <table>
        <tr id="test_1234" class="test">
          <th><span>TC Name</span></th>
          <td><a class="test__image" href="/media/BASELINE?sha=aaa"><img /></a></td>
          <td><a class="test__image" href="/media/ACTUAL?sha=bbb"><img /></a></td>
          <td><a class="test__image" href="/media/DIFF?sha=ccc"><img /></a></td>
          <td>pass</td>
        </tr>
      </table></body></html>`

    const imageContent = Buffer.from('PNG_DATA')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, text: async () => html })
      .mockResolvedValue({ ok: true, arrayBuffer: async () => imageContent.buffer })

    vi.stubGlobal('fetch', fetchMock)
    vi.mock('node:fs', () => ({
      writeFileSync: vi.fn(),
      mkdirSync: vi.fn(),
    }))

    const result = await fetchSpectreImages('http://spectre/projects/p/suites/s/runs/1#test_1234', '/tmp/test-dir')
    expect(result.spectreStatus).toBe('ok')
    expect(result.baselineImg).toContain('baseline.png')
    expect(result.actualImg).toContain('actual.png')
    expect(result.diffImg).toContain('diff.png')

    expect(fetchMock).toHaveBeenCalledWith(
      'http://spectre/projects/p/suites/s/runs/1',
      expect.objectContaining({ signal: expect.anything() })
    )
    expect(fetchMock).toHaveBeenCalledWith('http://spectre/media/BASELINE?sha=aaa', expect.any(Object))
    expect(fetchMock).toHaveBeenCalledWith('http://spectre/media/ACTUAL?sha=bbb', expect.any(Object))
    expect(fetchMock).toHaveBeenCalledWith('http://spectre/media/DIFF?sha=ccc', expect.any(Object))
  })

  it('falls back to first test row when no uid in fragment', async () => {
    const html = `<html><body>
      <table>
        <tr id="test_5555" class="test">
          <th><span>TC Name</span></th>
          <td><a href="/media/B?sha=1"><img /></a></td>
          <td><a href="/media/A?sha=2"><img /></a></td>
          <td><a href="/media/D?sha=3"><img /></a></td>
        </tr>
      </table></body></html>`

    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, text: async () => html })
      .mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })

    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchSpectreImages('http://spectre/projects/p/suites/s/runs/1', '/tmp/test-dir')
    expect(result.spectreStatus).toBe('ok')
  })

  it('returns partial when one image download fails', async () => {
    const html = `<html><body><tr id="test_1234">
      <td><a href="/media/B?sha=1"></a></td>
      <td><a href="/media/A?sha=2"></a></td>
      <td><a href="/media/D?sha=3"></a></td>
    </tr></body></html>`

    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, text: async () => html })
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })

    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchSpectreImages('http://spectre/projects/p/suites/s/runs/1#test_1234', '/tmp/test-dir')
    expect(result.spectreStatus).toBe('partial')
    expect(result.baselineImg).toContain('baseline.png')
    expect(result.actualImg).toBeNull()
    expect(result.diffImg).toContain('diff.png')
  })
})

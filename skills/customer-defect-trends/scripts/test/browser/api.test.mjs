import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getJson, loadInvestigationFamily, loadMetric, loadPreventionAction,
} from '../../../static/api.js'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('getJson', () => {
  it.each(['', 'not json', 'null'])('rejects a successful response with malformed JSON: %j', async (body) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, {
      status: 200,
      statusText: 'OK',
    })))

    await expect(getJson('/api/manager?release=25.08')).rejects.toMatchObject({
      message: 'Malformed JSON response (200 OK)',
      status: 200,
      body: null,
    })
  })

  it('rejects non-success responses with status and server detail', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ message: 'release bundle unavailable' }),
      { status: 503, statusText: 'Service Unavailable' },
    )))

    await expect(getJson('/api/manager?release=25.08')).rejects.toMatchObject({
      message: 'Request failed (503 Service Unavailable): release bundle unavailable',
      status: 503,
      body: { message: 'release bundle unavailable' },
    })
  })

  it('aborts a request after the bounded transport deadline', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((_path, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })))

    const pending = getJson('/api/manager')
    const expected = expect(pending).rejects.toThrow('Request timed out after 15000ms: /api/manager')
    await vi.advanceTimersByTimeAsync(15_000)

    await expected
  })

  it('includes the selected immutable bundle in every release detail URL', async () => {
    const paths = []
    vi.stubGlobal('fetch', vi.fn(async (path) => {
      paths.push(path)
      return new Response('{}', { status: 200, statusText: 'OK' })
    }))

    await Promise.all([
      loadMetric('metric/id', '25.12', 'bundle-a'),
      loadInvestigationFamily('family/id', '25.12', 'bundle-a'),
      loadPreventionAction('action/id', '25.12', 'bundle-a'),
    ])

    expect(paths).toEqual([
      '/api/metrics/metric%2Fid?release=25.12&bundleVersion=bundle-a',
      '/api/investigation/family%2Fid?release=25.12&bundleVersion=bundle-a',
      '/api/prevention/action%2Fid?release=25.12&bundleVersion=bundle-a',
    ])
  })
})

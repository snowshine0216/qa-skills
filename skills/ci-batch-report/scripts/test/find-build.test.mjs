import { describe, it, expect, vi, afterEach } from 'vitest'
import { findBuildByVersion, fetchBuildsForJob } from '../find-build.mjs'

// Helper: create a build object with MSTR_PLATFORM_VERSION parameter
function makeBuild({ number, result, building = false, url, version }) {
  return {
    number,
    result,
    building,
    url: url ?? `http://ci/job/MyJob/${number}/`,
    actions: [{ parameters: [{ name: 'MSTR_PLATFORM_VERSION', value: version }] }],
  }
}

describe('findBuildByVersion', () => {
  it('returns the build with the highest number when multiple match', () => {
    const builds = [
      makeBuild({ number: 5, result: 'FAILURE', version: '11.60400.0106' }),
      makeBuild({ number: 8, result: 'SUCCESS', version: '11.60400.0106' }),
      makeBuild({ number: 3, result: 'FAILURE', version: '11.60400.0106' }),
    ]
    const result = findBuildByVersion(builds, '11.60400.0106')
    expect(result).toMatchObject({ number: 8, result: 'SUCCESS' })
  })

  it('returns building: true and result: null for an in-progress build', () => {
    const builds = [makeBuild({ number: 10, result: null, building: true, version: '11.60400.0106' })]
    const result = findBuildByVersion(builds, '11.60400.0106')
    expect(result).toMatchObject({ number: 10, result: null, building: true })
  })

  it('returns null when no build matches the version', () => {
    const builds = [makeBuild({ number: 1, result: 'SUCCESS', version: '11.00000.0001' })]
    const result = findBuildByVersion(builds, '11.60400.0106')
    expect(result).toBeNull()
  })

  it('returns null for an empty builds array', () => {
    const result = findBuildByVersion([], '11.60400.0106')
    expect(result).toBeNull()
  })

  it('handles builds where actions is null without crashing', () => {
    const builds = [{ number: 1, result: 'SUCCESS', building: false, url: 'http://ci/1/', actions: null }]
    const result = findBuildByVersion(builds, '11.60400.0106')
    expect(result).toBeNull()
  })

  it('handles builds where actions is empty array without crashing', () => {
    const builds = [{ number: 1, result: 'SUCCESS', building: false, url: 'http://ci/1/', actions: [] }]
    const result = findBuildByVersion(builds, '11.60400.0106')
    expect(result).toBeNull()
  })

  it('returns only { number, result, building, url } fields', () => {
    const builds = [makeBuild({ number: 2, result: 'SUCCESS', version: '1.0.0' })]
    const result = findBuildByVersion(builds, '1.0.0')
    expect(Object.keys(result).sort()).toEqual(['building', 'number', 'result', 'url'])
  })
})

describe('fetchBuildsForJob', () => {
  afterEach(() => vi.restoreAllMocks())

  it('returns parsed JSON on success', async () => {
    const payload = { builds: [{ number: 1 }] }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => payload,
    }))
    const result = await fetchBuildsForJob('http://ci', 'Basic abc', 'MyJob')
    expect(result).toEqual(payload)
  })

  it('throws "Job not found" on 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      json: async () => ({}),
    }))
    await expect(fetchBuildsForJob('http://ci', 'Basic abc', 'MissingJob'))
      .rejects.toThrow('Job not found: MissingJob')
  })

  it('throws auth error hint on 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({}),
    }))
    await expect(fetchBuildsForJob('http://ci', 'Basic bad', 'MyJob'))
      .rejects.toThrow(/Jenkins auth failed for http:\/\/ci/)
  })

  it('throws auth error hint on 403', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      json: async () => ({}),
    }))
    await expect(fetchBuildsForJob('http://ci', 'Basic bad', 'MyJob'))
      .rejects.toThrow(/JENKINS_\*_USER/)
  })

  it('throws generic API error for other non-2xx responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: async () => ({}),
    }))
    await expect(fetchBuildsForJob('http://ci', 'Basic abc', 'MyJob'))
      .rejects.toThrow('Jenkins API error: 500 Internal Server Error')
  })

  it('throws on network timeout (AbortError)', async () => {
    const abortError = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortError))
    await expect(fetchBuildsForJob('http://ci', 'Basic abc', 'MyJob'))
      .rejects.toThrow('The operation was aborted')
  })
})

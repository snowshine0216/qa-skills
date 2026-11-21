import { describe, it, expect } from 'vitest'
import { devopsClient, DEVOPS_BASE } from '../../lib/io/devops.mjs'

function fakeFetch(bodies) {
  const urls = []
  const fetchFn = async (url) => {
    urls.push(url)
    const body = bodies[url]
    if (!body) return { ok: false, status: 500, json: async () => ({}) }
    return { ok: true, status: 200, json: async () => body }
  }
  return { fetchFn, urls }
}

describe('devopsClient', () => {
  it('latest reads the official latest for a branch', async () => {
    const url = `${DEVOPS_BASE}/api/version/official/latest?branch=m2021`
    const { fetchFn } = fakeFetch({ [url]: { latest_container_version: '11.6.1200.0093' } })
    expect(await devopsClient(fetchFn).latest('m2021')).toEqual({ latest_container_version: '11.6.1200.0093' })
  })
  it('dockerTags caches per version within one client', async () => {
    const url = `${DEVOPS_BASE}/api/docker/tags?query_version=11.6.1200.0093`
    const { fetchFn, urls } = fakeFetch({ [url]: { images: [] } })
    const client = devopsClient(fetchFn)
    await client.dockerTags('11.6.1200.0093')
    await client.dockerTags('11.6.1200.0093')
    expect(urls).toEqual([url])
    expect(client.dockerTagsUrl('11.6.1200.0093')).toBe(url)
  })
  it('throws on a non-OK response', async () => {
    const { fetchFn } = fakeFetch({})
    await expect(devopsClient(fetchFn).latest('m2021')).rejects.toThrow(/devops-api .* HTTP 500/)
  })
  it('the thrown error carries the HTTP status so callers can tell 5xx from auth failures', async () => {
    const { fetchFn } = fakeFetch({})
    await expect(devopsClient(fetchFn).dockerTags('11.7.0100.0001')).rejects.toMatchObject({ status: 500 })
  })
})

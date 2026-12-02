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

  describe('retry', () => {
    const url = `${DEVOPS_BASE}/api/version/official/latest?branch=m2021`
    const scripted = (responses) => {
      const calls = []
      const fetchFn = async (u) => {
        calls.push(u)
        const r = responses[Math.min(calls.length - 1, responses.length - 1)]
        if (r instanceof Error) throw r
        return r
      }
      return { fetchFn, calls }
    }
    const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) })
    const fail = (status, body = {}) => ({ ok: false, status, json: async () => body, text: async () => JSON.stringify(body) })
    const noSleep = { sleep: async () => {} }

    it('retries a 5xx and returns the later success', async () => {
      const { fetchFn, calls } = scripted([fail(503), fail(500), ok({ v: 1 })])
      expect(await devopsClient(fetchFn, DEVOPS_BASE, noSleep).latest('m2021')).toEqual({ v: 1 })
      expect(calls).toHaveLength(3)
    })
    it('retries a network error', async () => {
      const { fetchFn, calls } = scripted([new TypeError('fetch failed'), ok({ v: 2 })])
      expect(await devopsClient(fetchFn, DEVOPS_BASE, noSleep).latest('m2021')).toEqual({ v: 2 })
      expect(calls).toHaveLength(2)
    })
    it('gives up after the attempt cap and names the attempts', async () => {
      const { fetchFn, calls } = scripted([fail(500)])
      await expect(devopsClient(fetchFn, DEVOPS_BASE, noSleep).latest('m2021')).rejects.toThrow(/HTTP 500 after 3 attempts/)
      expect(calls).toHaveLength(3)
    })
    it('does not retry a 4xx', async () => {
      const { fetchFn, calls } = scripted([fail(404)])
      await expect(devopsClient(fetchFn, DEVOPS_BASE, noSleep).latest('m2021')).rejects.toThrow(/HTTP 404/)
      expect(calls).toHaveLength(1)
    })
    it('does not retry a 500 for a version devops does not know (missing manifest ref)', async () => {
      const body = { error: 'GET https://api.github.com/repos/x/buildscripts/contents/manifest.json?ref=11.7.0100.0000_container: 404 - No commit found for the ref 11.7.0100.0000_container' }
      const { fetchFn, calls } = scripted([fail(500, body)])
      await expect(devopsClient(fetchFn, DEVOPS_BASE, noSleep).dockerTags('11.7.0100.0000')).rejects.toThrow(/HTTP 500.*unknown version/)
      expect(calls).toHaveLength(1)
    })
    it('waits with growing backoff between attempts', async () => {
      const waits = []
      const { fetchFn } = scripted([fail(502), fail(502), ok({})])
      await devopsClient(fetchFn, DEVOPS_BASE, { sleep: async (ms) => { waits.push(ms) } }).latest('m2021')
      expect(waits).toEqual([1000, 2000])
    })
  })
})

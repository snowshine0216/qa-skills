import { describe, it, expect } from 'vitest'
import {
  parseExecutable,
  pollConfig,
  pollQueueItem,
  queueItemApiUrl,
} from '../../lib/queue-item/queueItem.mjs'

describe('queueItemApiUrl', () => {
  it('appends /api/json when the URL has a trailing slash', () => {
    expect(queueItemApiUrl('http://ci/queue/item/99/')).toBe('http://ci/queue/item/99/api/json')
  })

  it('appends /api/json when the URL has no trailing slash', () => {
    expect(queueItemApiUrl('http://ci/queue/item/99')).toBe('http://ci/queue/item/99/api/json')
  })

  it('leaves an api/json suffix unchanged', () => {
    expect(queueItemApiUrl('http://ci/queue/item/99/api/json')).toBe('http://ci/queue/item/99/api/json')
  })

  it('strips a trailing slash after api/json', () => {
    expect(queueItemApiUrl('http://ci/queue/item/99/api/json/')).toBe('http://ci/queue/item/99/api/json')
  })
})

describe('parseExecutable', () => {
  it('returns number and url when executable is present', () => {
    expect(parseExecutable({
      executable: { number: 42, url: 'http://ci/job/Foo/42/' },
    })).toEqual({ number: 42, url: 'http://ci/job/Foo/42/' })
  })

  it('returns null when the item is still queued', () => {
    expect(parseExecutable({})).toBeNull()
    expect(parseExecutable({ executable: { url: 'http://ci/job/Foo/42/' } })).toBeNull()
  })
})

describe('pollConfig', () => {
  it('defaults interval to 2000ms and max attempts to unlimited', () => {
    expect(pollConfig({})).toEqual({ intervalMs: 2000, maxAttempts: 0 })
  })

  it('reads JENKINS_POLL_MS and JENKINS_POLL_MAX', () => {
    expect(pollConfig({ JENKINS_POLL_MS: '1', JENKINS_POLL_MAX: '7' }))
      .toEqual({ intervalMs: 1, maxAttempts: 7 })
  })
})

describe('pollQueueItem', () => {
  it('polls until executable.number is present', async () => {
    const calls = []
    const sleeps = []
    const result = await pollQueueItem({
      getJson: async (url) => {
        calls.push(url)
        if (calls.length === 1) return { status: 200, body: {} }
        return {
          status: 200,
          body: { executable: { number: 42, url: 'http://ci/job/Foo/42/' } },
        }
      },
      sleep: async (ms) => { sleeps.push(ms) },
      queueUrl: 'http://ci/queue/item/99/',
      intervalMs: 1,
      maxAttempts: 5,
    })
    expect(result).toEqual({
      ok: true,
      url: 'http://ci/queue/item/99/',
      gone: false,
      executable: { number: 42, url: 'http://ci/job/Foo/42/' },
    })
    expect(calls).toEqual(['http://ci/queue/item/99/api/json', 'http://ci/queue/item/99/api/json'])
    expect(sleeps).toEqual([1])
  })

  it('returns gone when the queue item is HTTP 404', async () => {
    const result = await pollQueueItem({
      getJson: async () => ({ status: 404, body: 'not found' }),
      sleep: async () => {},
      queueUrl: 'http://ci/queue/item/404/',
      intervalMs: 1,
      maxAttempts: 3,
    })
    expect(result).toEqual({
      ok: false,
      url: 'http://ci/queue/item/404/',
      gone: true,
      executable: null,
    })
  })

  it('stops a stuck queue when maxAttempts is set', async () => {
    await expect(pollQueueItem({
      getJson: async () => ({ status: 200, body: {} }),
      sleep: async () => {},
      queueUrl: 'http://ci/queue/item/99/',
      intervalMs: 1,
      maxAttempts: 2,
    })).rejects.toThrow(/still queued/)
  })
})

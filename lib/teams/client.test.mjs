import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  validateWebhookUrl,
  buildTextPayload,
  buildAdaptiveCardPayload,
  estimatePayloadSize,
} from './client.mjs'

describe('validateWebhookUrl', () => {
  it('accepts valid Teams webhook URL', () => {
    expect(() =>
      validateWebhookUrl('https://org.webhook.office.com/webhookb2/abc')
    ).not.toThrow()
  })

  it('rejects non-https URL', () => {
    expect(() =>
      validateWebhookUrl('http://org.webhook.office.com/webhookb2/abc')
    ).toThrow()
  })

  it('rejects empty string', () => {
    expect(() => validateWebhookUrl('')).toThrow()
  })

  it('rejects non-string', () => {
    expect(() => validateWebhookUrl(null)).toThrow()
    expect(() => validateWebhookUrl(undefined)).toThrow()
  })
})

describe('buildTextPayload', () => {
  it('builds a valid text payload', () => {
    const payload = buildTextPayload('Hello Teams')
    expect(payload.type).toBe('message')
    expect(payload.attachments).toHaveLength(1)
    expect(payload.attachments[0].contentType).toBe('application/vnd.microsoft.card.adaptive')
  })

  it('embeds text in card body', () => {
    const payload = buildTextPayload('Test message')
    const card = payload.attachments[0].content
    expect(JSON.stringify(card)).toContain('Test message')
  })
})

describe('buildAdaptiveCardPayload', () => {
  it('builds payload with body and actions', () => {
    const body = [{ type: 'TextBlock', text: 'Hello' }]
    const actions = [{ type: 'Action.OpenUrl', title: 'View', url: 'https://example.com' }]
    const payload = buildAdaptiveCardPayload(body, actions, [])
    const card = payload.attachments[0].content
    expect(card.type).toBe('AdaptiveCard')
    expect(card.body).toEqual(body)
    expect(card.actions).toEqual(actions)
  })
})

describe('estimatePayloadSize', () => {
  it('returns byte size estimate', () => {
    const payload = buildTextPayload('hello')
    const size = estimatePayloadSize(payload)
    expect(size).toBeGreaterThan(0)
    expect(size).toBeLessThan(28_000)
  })
})

describe('postToWebhook retry behavior', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('retries on 429 exactly maxRetries times', async () => {
    const { postToWebhook } = await import('./client.mjs')

    let callCount = 0
    global.fetch = vi.fn().mockImplementation(() => {
      callCount++
      return Promise.resolve({ ok: false, status: 429, text: () => Promise.resolve('rate limited') })
    })

    // Run timers and assertion concurrently to avoid unhandled rejection window
    const promise = postToWebhook(
      'https://org.webhook.office.com/webhookb2/test',
      { type: 'message' },
      { maxRetries: 3, baseDelay: 100 }
    ).catch(() => {})  // suppress unhandled rejection

    await vi.runAllTimersAsync()
    await promise
    // 1 initial + 3 retries = 4 calls
    expect(callCount).toBe(4)
  })

  it('does NOT retry on 400', async () => {
    const { postToWebhook } = await import('./client.mjs')

    let callCount = 0
    global.fetch = vi.fn().mockImplementation(() => {
      callCount++
      return Promise.resolve({ ok: false, status: 400, text: () => Promise.resolve('bad request') })
    })

    await expect(
      postToWebhook('https://org.webhook.office.com/webhookb2/test', { type: 'message' }, { maxRetries: 3 })
    ).rejects.toThrow()

    expect(callCount).toBe(1)
  })

  it('succeeds without retry on 200', async () => {
    const { postToWebhook } = await import('./client.mjs')

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve('1'),
    })

    await expect(
      postToWebhook('https://org.webhook.office.com/webhookb2/test', { type: 'message' })
    ).resolves.not.toThrow()

    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('postMessage', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('sends a text message successfully', async () => {
    const { postMessage } = await import('./client.mjs')
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: () => Promise.resolve('') })
    await expect(postMessage('https://org.webhook.office.com/test', 'hello')).resolves.not.toThrow()
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('throws when message exceeds 28KB', async () => {
    const { postMessage } = await import('./client.mjs')
    const huge = 'x'.repeat(30_000)
    await expect(postMessage('https://org.webhook.office.com/test', huge)).rejects.toThrow(/too large/)
  })
})

describe('postAdaptiveCard', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('sends an adaptive card successfully', async () => {
    const { postAdaptiveCard } = await import('./client.mjs')
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, text: () => Promise.resolve('') })
    await expect(
      postAdaptiveCard('https://org.webhook.office.com/test', [{ type: 'TextBlock', text: 'hi' }], [], [])
    ).resolves.not.toThrow()
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('throws when card exceeds 28KB', async () => {
    const { postAdaptiveCard } = await import('./client.mjs')
    const hugeBody = Array.from({ length: 500 }, (_, i) => ({ type: 'TextBlock', text: 'x'.repeat(100) + i }))
    await expect(
      postAdaptiveCard('https://org.webhook.office.com/test', hugeBody, [], [])
    ).rejects.toThrow(/too large/)
  })
})

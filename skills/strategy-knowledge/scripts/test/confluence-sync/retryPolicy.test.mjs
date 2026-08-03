import { describe, expect, it, vi } from 'vitest'
import { classifyRetry, retryDelayMs, runWithRetry } from '../../lib/confluence-sync/retryPolicy.mjs'

describe('retryPolicy', () => {
  it('honors Retry-After for 429 and caps exponential backoff', () => {
    expect(classifyRetry({ status: 429 })).toEqual({ retryable: true, reason: 'http-429' })
    expect(retryDelayMs({ attempt: 1, retryAfter: '2', initialBackoffMs: 100, maxBackoffMs: 1000 })).toBe(1000)
    expect(retryDelayMs({ attempt: 9, initialBackoffMs: 100, maxBackoffMs: 1000 })).toBe(1000)
  })

  it('retries transient failures only up to max attempts', async () => {
    const sleep = vi.fn(async () => {})
    let attempts = 0
    const operation = async () => {
      attempts += 1
      if (attempts < 3) throw Object.assign(new Error('busy'), { status: 503 })
      return 'ok'
    }

    await expect(runWithRetry(operation, {
      maxAttempts: 3,
      initialBackoffMs: 10,
      maxBackoffMs: 20,
      sleep,
    })).resolves.toMatchObject({ value: 'ok', attempts: 3 })
    expect(sleep).toHaveBeenCalledTimes(2)
  })

  it('does not retry permanent failures', async () => {
    const sleep = vi.fn(async () => {})
    await expect(runWithRetry(async () => {
      throw Object.assign(new Error('forbidden'), { status: 403 })
    }, { maxAttempts: 3, initialBackoffMs: 1, maxBackoffMs: 2, sleep })).rejects.toMatchObject({ attempts: 1 })
    expect(sleep).not.toHaveBeenCalled()
  })
})

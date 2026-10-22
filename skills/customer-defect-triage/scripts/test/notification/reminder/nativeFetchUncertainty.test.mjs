import { afterEach, expect, it, vi } from 'vitest'
import { DUE, fixture, occurrences } from './fixtures.mjs'

const due = async (h) => (await occurrences(h)).filter((item) => item.cycleAt === DUE)

afterEach(() => vi.restoreAllMocks())

const nativeFetchFailures = [
  ['wrapped headers timeout', () => new TypeError('fetch failed', { cause: Object.assign(
    new Error('Headers Timeout Error'), { code: 'UND_ERR_HEADERS_TIMEOUT' }) }), 'UND_ERR_HEADERS_TIMEOUT'],
  ['wrapped socket loss', () => new TypeError('fetch failed', { cause: Object.assign(
    new Error('socket lost'), { code: 'UND_ERR_SOCKET' }) }), 'UND_ERR_SOCKET'],
  ['unclassified native fetch failure', () => new TypeError('fetch failed'), 'fetch failed'],
  ['native abort', () => new DOMException('The operation was aborted', 'AbortError'), 'AbortError'],
  ['native timeout', () => new DOMException('The operation timed out', 'TimeoutError'), 'TimeoutError'],
  ['wrapped native timeout', () => new TypeError('fetch failed', {
    cause: new DOMException('The operation timed out', 'TimeoutError'),
  }), 'TimeoutError'],
  ['explicit SEND_FAILURE', () => Object.assign(new Error('provider outcome unknown'), {
    type: 'SEND_FAILURE',
  }), 'SEND_FAILURE'],
]

it.each(nativeFetchFailures)('keeps %s uncertain across both durable queues and retries the same occurrences', async (_label, failure, diagnostic) => {
  const h = await fixture({ noProgressOnly: false })
  let calls = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    calls += 1
    if (calls === 1) throw failure()
    return { ok: true, status: 200 }
  })

  const first = (await h.refresh(DUE, { clients: {} })).notification.reminder
  const initial = await due(h)
  expect(calls).toBe(1)
  expect(first.status).toBe('uncertain')
  expect(initial).toHaveLength(2)
  for (const item of initial) expect(item).toMatchObject({ status: 'uncertain', attempts: 1,
    updatedAt: DUE, receipts: [{ status: 'uncertain', sent: false, at: DUE }] })
  expect(JSON.stringify(initial)).toContain(diagnostic)

  const later = '2026-11-09T02:00:00.000Z'
  const retried = (await h.refresh(later, { clients: {} })).notification.reminder
  expect(calls).toBe(2)
  expect(retried.status).toBe('delivered')
  const saved = await due(h)
  for (const item of saved) {
    const original = initial.find((entry) => entry.queue === item.queue)
    expect(item).toMatchObject({ id: original.id, snapshotId: original.snapshotId,
      status: 'delivered', attempts: 2, updatedAt: later })
    expect(item.receipts.map((receipt) => receipt.status)).toEqual(['uncertain', 'success'])
    expect(item.receipts.map((receipt) => receipt.at)).toEqual([DUE, later])
  }
})

it.each([
  ['missing webhook', { TEAMS_WEBHOOK_URL: '' }, 0, 'teams_webhook_missing'],
  ['invalid webhook URL', { TEAMS_WEBHOOK_URL: 'http://example.test/private-token' }, 0, 'teams_webhook_url_invalid'],
  ['HTTP 400 rejection', null, 1, 'teams_webhook_rejected_400'],
])('keeps deterministic %s failures failed', async (label, envOverrides, expectedFetches, reason) => {
  const h = await fixture({ noProgressOnly: false })
  let calls = 0
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    calls += 1
    return { ok: false, status: 400, text: async () => 'authorization=private-value' }
  })
  const env = { ...h.options.env, ...(envOverrides ?? {}) }
  const result = await h.refresh(DUE, { clients: {}, env })
  const saved = await due(h)
  expect(calls).toBe(expectedFetches)
  expect(result.notification.reminder.status).toBe('failed')
  expect(saved).toHaveLength(2)
  for (const item of saved) expect(item).toMatchObject({ status: 'failed', attempts: 1,
    receipts: [{ status: 'failed', reason, sent: false }] })
  if (label === 'HTTP 400 rejection') {
    expect(saved.map((item) => item.receipts[0].reason)).toEqual([
      'teams_webhook_rejected_400', 'teams_webhook_rejected_400',
    ])
    expect(saved.some((item) => item.receipts[0].reason.includes('private-value'))).toBe(false)
  }
  if (label === 'invalid webhook URL') {
    expect(saved.map((item) => item.receipts[0].reason)).toEqual([
      'teams_webhook_url_invalid', 'teams_webhook_url_invalid',
    ])
    expect(saved.some((item) => item.receipts[0].reason.includes('private-token'))).toBe(false)
  }
})

it('keeps a native fetch failure with ERR_INVALID_URL failed and sanitizes its durable reason', async () => {
  const h = await fixture({ noProgressOnly: false })
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed', {
    cause: Object.assign(new TypeError('Invalid URL https://example.invalid/private-url-secret'), {
      code: 'ERR_INVALID_URL',
    }),
  }))
  expect((await h.refresh(DUE, { clients: {} })).notification.reminder.status).toBe('failed')
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][1].method).toBe('POST')
  const saved = await due(h)
  expect(saved).toHaveLength(2)
  for (const item of saved) expect(item).toMatchObject({ status: 'failed', attempts: 1,
    receipts: [{ status: 'failed', reason: 'ERR_INVALID_URL', sent: false, at: DUE }] })
  expect(JSON.stringify(saved)).not.toContain('private-url-secret')
})

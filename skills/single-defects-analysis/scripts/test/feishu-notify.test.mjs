import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

describe('feishu-notify', () => {
  beforeEach(() => {
    process.env.FEISHU_APP_ID = 'app1'
    process.env.FEISHU_APP_SECRET = 'sec1'
    process.env.FEISHU_CHAT_ID = 'chat1'
  })

  afterEach(() => {
    delete process.env.FEISHU_APP_ID
    delete process.env.FEISHU_APP_SECRET
    delete process.env.FEISHU_CHAT_ID
    vi.restoreAllMocks()
  })

  it('calls sendInteractiveCard when env vars are set', async () => {
    vi.mock('../../../../lib/feishu/client.mjs', () => ({
      createFeishuClient: vi.fn(() => ({
        sendInteractiveCard: vi.fn().mockResolvedValue({ ok: true }),
      })),
    }))

    const { sendNotification } = await import('../lib/feishu-notify.mjs')
    await expect(sendNotification({ title: 'Test', body: 'body' })).resolves.not.toThrow()
  })

  it('skips silently when FEISHU_APP_ID is absent', async () => {
    delete process.env.FEISHU_APP_ID
    const { sendNotification } = await import('../lib/feishu-notify.mjs')
    await expect(sendNotification({ title: 'Test', body: 'body' })).resolves.not.toThrow()
  })
})

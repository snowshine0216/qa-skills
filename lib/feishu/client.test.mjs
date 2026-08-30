import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { buildMessagePayload, classifyFeishuSendError, createFeishuClient, createFeishuLogger } from './client.mjs'

describe('buildMessagePayload', () => {
  it('builds text message payload', () => {
    const payload = buildMessagePayload('oc_test_chat', 'Hello Feishu', 'text')
    expect(payload.receive_id).toBe('oc_test_chat')
    expect(payload.msg_type).toBe('text')
    expect(payload.content).toBe(JSON.stringify({ text: 'Hello Feishu' }))
  })

  it('builds interactive card payload', () => {
    const card = { elements: [{ tag: 'div', text: { content: 'Hello', tag: 'lark_md' } }] }
    const payload = buildMessagePayload('oc_test_chat', card, 'interactive')
    expect(payload.msg_type).toBe('interactive')
    expect(JSON.parse(payload.content)).toEqual(card)
  })

  it('is deterministic', () => {
    const a = buildMessagePayload('chat1', 'msg', 'text')
    const b = buildMessagePayload('chat1', 'msg', 'text')
    expect(a).toEqual(b)
  })
})

describe('classifyFeishuSendError', () => {
  it('classifies tenant_access_token destructure as AUTH_FAILURE', () => {
    expect(classifyFeishuSendError(
      new Error("Cannot destructure property 'tenant_access_token' of 'undefined' as it is undefined."),
    )).toBe('AUTH_FAILURE')
  })

  it('classifies a token-endpoint mention as AUTH_FAILURE', () => {
    expect(classifyFeishuSendError(new Error('token endpoint returned 400'))).toBe('AUTH_FAILURE')
  })

  it('classifies a plain message-create 400 as SEND_FAILURE', () => {
    expect(classifyFeishuSendError(new Error('Request failed with status code 400'))).toBe('SEND_FAILURE')
  })
})

describe('sendMessage', () => {
  it('calls client.im.message.create with text payload', async () => {
    const { sendMessage } = await import('./client.mjs')
    const mockClient = {
      im: { message: { create: vi.fn().mockResolvedValue({}) } },
    }
    await sendMessage(mockClient, 'oc_chat_1', 'Hello')
    expect(mockClient.im.message.create).toHaveBeenCalledWith({
      params: { receive_id_type: 'chat_id' },
      data: expect.objectContaining({ receive_id: 'oc_chat_1', msg_type: 'text' }),
    })
  })

  it('throws typed SEND_FAILURE when SDK throws', async () => {
    const { sendMessage } = await import('./client.mjs')
    const mockClient = {
      im: { message: { create: vi.fn().mockRejectedValue(new Error('network error')) } },
    }
    await expect(sendMessage(mockClient, 'oc_chat_1', 'Hello')).rejects.toMatchObject({
      type: 'SEND_FAILURE',
      message: expect.stringContaining('network error'),
    })
  })

  it('throws typed AUTH_FAILURE when create rejects with tenant_access_token destructure', async () => {
    const { sendMessage } = await import('./client.mjs')
    const mockClient = {
      im: { message: { create: vi.fn().mockRejectedValue(
        new Error("Cannot destructure property 'tenant_access_token' of 'undefined' as it is undefined."),
      ) } },
    }
    await expect(sendMessage(mockClient, 'oc_chat_1', 'Hello')).rejects.toMatchObject({
      type: 'AUTH_FAILURE',
      message: expect.stringContaining('tenant_access_token'),
    })
  })
})

describe('createFeishuLogger', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('never prints sentinel credentials from axios-like errors', () => {
    const lines = []
    const logger = createFeishuLogger({ write: (line) => lines.push(String(line)) })
    const axiosLike = {
      message: 'Request failed with status code 400',
      code: 'ERR_BAD_REQUEST',
      config: {
        headers: { Authorization: 'Bearer SENTINEL_APP_SECRET_abc' },
        data: { app_id: 'SENTINEL_APP_ID_xyz', app_secret: 'SENTINEL_APP_SECRET_abc' },
        auth: { username: 'SENTINEL_APP_ID_xyz', password: 'SENTINEL_APP_SECRET_abc' },
      },
    }
    logger.error(axiosLike)
    logger.error([{ message: axiosLike.message, config: axiosLike.config, request: axiosLike.config }])
    const dumped = lines.join('\n')
    expect(dumped).toMatch(/ERR_BAD_REQUEST|Request failed/)
    expect(dumped).not.toContain('SENTINEL_APP_SECRET_abc')
    expect(dumped).not.toContain('SENTINEL_APP_ID_xyz')
    expect(dumped).not.toContain('Authorization')
  })

  it('createFeishuClient injects the redacting logger so SDK dumps stay secret-free', () => {
    const captured = []
    vi.spyOn(console, 'error').mockImplementation((...args) => { captured.push(args.map(String).join(' ')) })
    vi.spyOn(console, 'log').mockImplementation((...args) => { captured.push(args.map(String).join(' ')) })
    const client = createFeishuClient('SENTINEL_APP_ID_xyz', 'SENTINEL_APP_SECRET_abc')
    client.logger.error({
      message: 'Request failed with status code 400',
      config: {
        headers: { Authorization: 'Bearer SENTINEL_APP_SECRET_abc' },
        data: { app_secret: 'SENTINEL_APP_SECRET_abc', app_id: 'SENTINEL_APP_ID_xyz' },
      },
    })
    const dumped = captured.join('\n')
    expect(dumped).not.toContain('SENTINEL_APP_SECRET_abc')
    expect(dumped).not.toContain('SENTINEL_APP_ID_xyz')
  })
})

describe('sendInteractiveCard', () => {
  it('calls client.im.message.create with interactive payload', async () => {
    const { sendInteractiveCard } = await import('./client.mjs')
    const card = { elements: [], header: { title: { content: 'Test', tag: 'plain_text' } } }
    const mockClient = {
      im: { message: { create: vi.fn().mockResolvedValue({}) } },
    }
    await sendInteractiveCard(mockClient, 'oc_chat_1', card)
    expect(mockClient.im.message.create).toHaveBeenCalledWith({
      params: { receive_id_type: 'chat_id' },
      data: expect.objectContaining({ receive_id: 'oc_chat_1', msg_type: 'interactive' }),
    })
  })

  it('throws typed SEND_FAILURE when SDK throws', async () => {
    const { sendInteractiveCard } = await import('./client.mjs')
    const card = { elements: [] }
    const mockClient = {
      im: { message: { create: vi.fn().mockRejectedValue(new Error('timeout')) } },
    }
    await expect(sendInteractiveCard(mockClient, 'oc_chat_1', card)).rejects.toMatchObject({
      type: 'SEND_FAILURE',
      message: expect.stringContaining('timeout'),
    })
  })

  it('throws typed AUTH_FAILURE when create rejects with tenant_access_token destructure', async () => {
    const { sendInteractiveCard } = await import('./client.mjs')
    const mockClient = {
      im: { message: { create: vi.fn().mockRejectedValue(
        new Error("Cannot destructure property 'tenant_access_token' of 'undefined' as it is undefined."),
      ) } },
    }
    await expect(sendInteractiveCard(mockClient, 'oc_chat_1', { elements: [] })).rejects.toMatchObject({
      type: 'AUTH_FAILURE',
      message: expect.stringContaining('tenant_access_token'),
    })
  })

  it('throws typed SEND_FAILURE when im.message.create 400 and a token is already present', async () => {
    const { sendInteractiveCard } = await import('./client.mjs')
    const mockClient = {
      im: { message: { create: vi.fn().mockRejectedValue(
        new Error('Request failed with status code 400'),
      ) } },
    }
    await expect(sendInteractiveCard(mockClient, 'oc_chat_1', { elements: [] })).rejects.toMatchObject({
      type: 'SEND_FAILURE',
      message: expect.stringContaining('Request failed with status code 400'),
    })
  })
})

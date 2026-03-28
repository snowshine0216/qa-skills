import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { buildMessagePayload } from './client.mjs'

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
})

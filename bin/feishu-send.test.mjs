import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../lib/env.mjs', () => ({
  getFeishuConfig: vi.fn(),
}))

vi.mock('../lib/feishu/client.mjs', () => ({
  createFeishuClient: vi.fn(),
  sendMessage: vi.fn(),
}))

describe('bin/feishu-send argument dispatch', () => {
  let exitSpy
  let consoleErrorSpy
  let origArgv

  beforeEach(() => {
    vi.resetModules()
    origArgv = process.argv
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {})
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    process.argv = origArgv
    exitSpy.mockRestore()
    consoleErrorSpy.mockRestore()
  })

  async function loadBin() {
    await import('./feishu-send')
    await new Promise((r) => setTimeout(r, 20))
  }

  it('exits 1 with FEISHU_CHAT_ID message when 1 arg and no default chat ID configured', async () => {
    const { getFeishuConfig } = await import('../lib/env.mjs')
    vi.mocked(getFeishuConfig).mockReturnValue({
      appId: 'cli_test', appSecret: 'secret', defaultChatId: null,
    })
    process.argv = ['node', 'bin/feishu-send', 'hello']

    await loadBin()

    const errorOutput = consoleErrorSpy.mock.calls.flat().join(' ')
    expect(errorOutput).toContain('FEISHU_CHAT_ID')
    expect(exitSpy).toHaveBeenCalledWith(1)
  })

  it('sends to defaultChatId when only message arg is provided', async () => {
    const { getFeishuConfig } = await import('../lib/env.mjs')
    const { createFeishuClient, sendMessage } = await import('../lib/feishu/client.mjs')
    const mockClient = {}
    vi.mocked(getFeishuConfig).mockReturnValue({
      appId: 'cli_test', appSecret: 'secret', defaultChatId: 'oc_default',
    })
    vi.mocked(createFeishuClient).mockReturnValue(mockClient)
    vi.mocked(sendMessage).mockResolvedValue(undefined)

    process.argv = ['node', 'bin/feishu-send', 'test message']

    await loadBin()

    expect(sendMessage).toHaveBeenCalledWith(mockClient, 'oc_default', 'test message')
    expect(exitSpy).toHaveBeenCalledWith(0)
  })

  it('uses first arg as chatId when two args are provided', async () => {
    const { getFeishuConfig } = await import('../lib/env.mjs')
    const { createFeishuClient, sendMessage } = await import('../lib/feishu/client.mjs')
    const mockClient = {}
    vi.mocked(getFeishuConfig).mockReturnValue({
      appId: 'cli_test', appSecret: 'secret', defaultChatId: null,
    })
    vi.mocked(createFeishuClient).mockReturnValue(mockClient)
    vi.mocked(sendMessage).mockResolvedValue(undefined)

    process.argv = ['node', 'bin/feishu-send', 'oc_explicit', 'my message']

    await loadBin()

    expect(sendMessage).toHaveBeenCalledWith(mockClient, 'oc_explicit', 'my message')
    expect(exitSpy).toHaveBeenCalledWith(0)
  })
})
